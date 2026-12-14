import { PoolClient } from "pg";
import { ApiError, can, Ctx } from "../ctx";
import { Db, nextNumber, one, q } from "../db";
import { activity, audit, idempotent, notify } from "../api";
import { createApproval } from "../approvals";
import { inr, qty as fq } from "../format";

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Record a supplier bill against a PO (3-way match: items up to received qty, charges up to ordered). Idempotent. */
export async function recordBill(c: PoolClient, ctx: Ctx, key: string | null, b: { po_id: string; bill_number: string; bill_date: string; due_date?: string | null; lines: { po_line_id: string; qty: number; unit_price?: number | null }[]; tax?: number | null }) {
  if (!can(ctx, "finance.bills")) throw new ApiError(403, "Only finance can record supplier bills.");
  return idempotent(c, ctx, "vendor_bill", key, async () => {
    const po = await one(`select * from purchase_orders where id=$1 and company_id=$2 for update`, [b.po_id, ctx.company.id], c);
    if (!po) throw new ApiError(404, "Purchase order not found.");
    if (["draft", "cancelled"].includes(po.status)) throw new ApiError(409, `Can't bill a ${po.status} PO.`);
    let subtotal = 0;
    const rows: any[] = [];
    for (const l of b.lines.filter((x) => x.qty > 0)) {
      const pl = await one(`select * from po_lines where id=$1 and po_id=$2 for update`, [l.po_line_id, po.id], c);
      if (!pl) throw new ApiError(422, "Line doesn't belong to this PO.");
      const cap = pl.kind === "item" ? Number(pl.qty_received) : Number(pl.qty_ordered);
      const avail = cap - Number(pl.qty_billed);
      if (l.qty > avail + 1e-9) throw new ApiError(409, pl.kind === "item"
        ? `"${pl.description}": only ${fq(avail)} ${pl.uom} received and not yet billed. Receive goods before billing them.`
        : `"${pl.description}" is already billed.`);
      const price = l.unit_price ?? Number(pl.unit_price);
      const amount = r2(l.qty * price);
      subtotal += amount;
      rows.push({ pl, qty: l.qty, price, amount });
    }
    if (!rows.length) throw new ApiError(422, "Enter a quantity on at least one line.");
    subtotal = r2(subtotal);
    const tax = b.tax ?? r2((subtotal * Number(po.gst_rate)) / 100);
    const bill = await one(`insert into vendor_bills(company_id, vendor_id, po_id, project_id, bill_number, bill_date, due_date, subtotal, tax, total, idempotency_key, created_by)
                            values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning *`,
      [ctx.company.id, po.vendor_id, po.id, po.project_id, b.bill_number, b.bill_date, b.due_date ?? null, subtotal, tax, r2(subtotal + tax), key, ctx.user.id], c);
    for (const r of rows) {
      await q(`insert into vendor_bill_lines(bill_id, po_line_id, description, qty, unit_price, amount) values ($1,$2,$3,$4,$5,$6)`, [bill.id, r.pl.id, r.pl.description, r.qty, r.price, r.amount], c);
      await q(`update po_lines set qty_billed = qty_billed + $2 where id=$1`, [r.pl.id, r.qty], c);
    }
    if (po.project_id) await activity(c, ctx, po.project_id, "vendor_bill", bill.id, `Supplier bill ${b.bill_number} recorded on ${po.number}: ${inr(subtotal)} + GST`, `/finance/bills/${bill.id}`);
    await audit(c, ctx, "vendor_bill", bill.id, "create", { po: po.number, subtotal, tax });
    return { id: bill.id, subtotal, tax, total: r2(subtotal + tax) };
  });
}

export async function payBill(c: PoolClient, ctx: Ctx, key: string | null, billId: string, b: { amount: number; paid_on: string; method?: string | null; reference?: string | null }) {
  if (!can(ctx, "finance.bills")) throw new ApiError(403, "Only finance can record supplier payments.");
  return idempotent(c, ctx, "vendor_payment", key, async () => {
    const bill = await one(`select * from vendor_bills where id=$1 and company_id=$2 for update`, [billId, ctx.company.id], c);
    if (!bill) throw new ApiError(404, "Bill not found.");
    const due = r2(Number(bill.total) - Number(bill.amount_paid));
    if (b.amount > due + 0.001) throw new ApiError(409, `Only ${inr(due)} is outstanding on this bill.`);
    const p = await one(`insert into vendor_payments(company_id, bill_id, amount, paid_on, method, reference, idempotency_key, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
      [ctx.company.id, billId, b.amount, b.paid_on, b.method ?? null, b.reference ?? null, key, ctx.user.id], c);
    const paid = r2(Number(bill.amount_paid) + b.amount);
    await q(`update vendor_bills set amount_paid=$2, status=$3 where id=$1`, [billId, paid, paid >= Number(bill.total) - 0.001 ? "paid" : "partially_paid"], c);
    await audit(c, ctx, "vendor_payment", p.id, "create", { bill: bill.bill_number, amount: b.amount });
    return { id: p.id, outstanding: r2(Number(bill.total) - paid) };
  });
}

export async function createInvoice(c: PoolClient, ctx: Ctx, b: { crm_company_id?: string | null; project_id?: string | null; issue_date: string; due_date?: string | null; description?: string | null; subtotal: number; gst_rate?: number }) {
  if (!can(ctx, "finance.write")) throw new ApiError(403, "Only finance can raise invoices.");
  const number = await nextNumber(c, ctx.company.id, "inv", "INV");
  const tax = r2((b.subtotal * (b.gst_rate ?? 18)) / 100);
  const inv = await one(`insert into invoices(company_id, number, crm_company_id, project_id, issue_date, due_date, description, subtotal, gst_rate, tax, total, created_by)
                         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning *`,
    [ctx.company.id, number, b.crm_company_id ?? null, b.project_id ?? null, b.issue_date, b.due_date ?? null, b.description ?? null, b.subtotal, b.gst_rate ?? 18, tax, r2(b.subtotal + tax), ctx.user.id], c);
  if (b.project_id) await activity(c, ctx, b.project_id, "invoice", inv.id, `Invoice ${number} raised: ${inr(inv.total)}`, `/finance/invoices/${inv.id}`);
  await audit(c, ctx, "invoice", inv.id, "create", { number, total: inv.total });
  return inv;
}

export async function receivePayment(c: PoolClient, ctx: Ctx, key: string | null, invoiceId: string, b: { amount: number; received_on: string; method?: string | null; reference?: string | null }) {
  if (!can(ctx, "finance.write")) throw new ApiError(403, "Only finance can record customer payments.");
  return idempotent(c, ctx, "invoice_payment", key, async () => {
    const inv = await one(`select * from invoices where id=$1 and company_id=$2 for update`, [invoiceId, ctx.company.id], c);
    if (!inv) throw new ApiError(404, "Invoice not found.");
    if (inv.status === "void") throw new ApiError(409, "Invoice is void.");
    const due = r2(Number(inv.total) - Number(inv.amount_received));
    if (b.amount > due + 0.001) throw new ApiError(409, `Only ${inr(due)} is outstanding on this invoice.`);
    const p = await one(`insert into invoice_payments(company_id, invoice_id, amount, received_on, method, reference, idempotency_key, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
      [ctx.company.id, invoiceId, b.amount, b.received_on, b.method ?? null, b.reference ?? null, key, ctx.user.id], c);
    const rec = r2(Number(inv.amount_received) + b.amount);
    await q(`update invoices set amount_received=$2, status=$3 where id=$1`, [invoiceId, rec, rec >= Number(inv.total) - 0.001 ? "paid" : "partially_paid"], c);
    await audit(c, ctx, "invoice_payment", p.id, "create", { invoice: inv.number, amount: b.amount });
    return { id: p.id, outstanding: r2(Number(inv.total) - rec) };
  });
}

export async function submitExpense(c: PoolClient, ctx: Ctx, b: { project_id?: string | null; category: string; description: string; amount: number; spent_on: string }) {
  if (!ctx.employee) throw new ApiError(409, "Your user isn't linked to an employee record.");
  const e = await one(`insert into expenses(company_id, employee_id, project_id, category, description, amount, spent_on, status) values ($1,$2,$3,$4,$5,$6,$7,'pending') returning *`,
    [ctx.company.id, ctx.employee.id, b.project_id ?? null, b.category, b.description, b.amount, b.spent_on], c);
  const ar = await createApproval(c, ctx, { kind: "expense", entityType: "expense", entityId: e.id, title: `Expense: ${b.description} (${inr(b.amount)})`, amount: b.amount, link: `/finance/expenses`, projectId: b.project_id });
  await q(`update expenses set approval_request_id=$2 where id=$1`, [e.id, ar.id], c);
  await audit(c, ctx, "expense", e.id, "create", { amount: b.amount });
  return e;
}

export async function reimburseExpense(c: PoolClient, ctx: Ctx, id: string) {
  if (!can(ctx, "finance.bills")) throw new ApiError(403, "Only finance can reimburse.");
  const e = await one(`update expenses set status='reimbursed', reimbursed_on=current_date where id=$1 and company_id=$2 and status='approved' returning *`, [id, ctx.company.id], c);
  if (!e) throw new ApiError(409, "Only approved expenses can be reimbursed (and only once).");
  const emp = await one(`select user_id from employees where id=$1`, [e.employee_id], c);
  await notify(c, ctx.company.id, [emp?.user_id], { kind: "expense", title: `Expense reimbursed: ${inr(e.amount)}`, link: "/finance/expenses" });
  await audit(c, ctx, "expense", id, "reimburse", { amount: e.amount });
  return { ok: true };
}

/**
 * Project financials. Every figure is excl. GST unless named "cash", because input GST is recoverable.
 *  - budget: project budget
 *  - committed: PO value (issued, not cancelled), items + one-time charges
 *  - billed: supplier bills recorded against those POs (actual cost from purchasing)
 *  - open_commitment: Σ (qty_ordered − qty_billed) × PO unit price  → committed = billed(at PO price) + open_commitment
 *  - received_not_billed: Σ max(0, qty_received − qty_billed) × unit price for item lines (goods in hand, bill pending)
 *  - expenses: approved + reimbursed employee expenses on the project
 *  - stock_issued: value of stock issued to the project from general stock (excludes parts bought on this project's own POs)
 *  - actual_cost = billed (all project bills) + expenses + stock_issued
 *  - forecast = actual_cost + open_commitment;  remaining_budget = budget − forecast
 *  - cash_paid: supplier payments (incl. GST) on project bills + reimbursed expenses
 *  - invoiced: customer invoices excl. GST; cash_received: customer payments (incl. GST)
 */
export async function projectFinancials(projectId: string, db: Db = undefined as any) {
  const p = await one(`select budget from projects where id=$1`, [projectId], db);
  const po = await one(`select coalesce(sum(pl.qty_ordered*pl.unit_price),0) committed,
                               coalesce(sum((pl.qty_ordered-pl.qty_billed)*pl.unit_price),0) open_commitment,
                               coalesce(sum(case when pl.kind='item' then greatest(pl.qty_received-pl.qty_billed,0)*pl.unit_price else 0 end),0) received_not_billed,
                               coalesce(sum(pl.qty_billed*pl.unit_price),0) billed_at_po_price
                        from po_lines pl join purchase_orders o on o.id=pl.po_id where o.project_id=$1 and o.status not in ('draft','cancelled')`, [projectId], db);
  const bills = await one(`select coalesce(sum(subtotal),0) billed, coalesce(sum(total),0) billed_gross from vendor_bills where project_id=$1 and status<>'void'`, [projectId], db);
  const paid = await one(`select coalesce(sum(vp.amount),0) n from vendor_payments vp join vendor_bills b on b.id=vp.bill_id where b.project_id=$1 and b.status<>'void'`, [projectId], db);
  const exp = await one(`select coalesce(sum(amount) filter (where status in ('approved','reimbursed')),0) approved, coalesce(sum(amount) filter (where status='reimbursed'),0) reimbursed from expenses where project_id=$1`, [projectId], db);
  const stock = await one(`select coalesce(sum(-qty*unit_cost),0) n from stock_movements where project_id=$1 and charge_to_project and kind in ('issue','return')`, [projectId], db);
  const inv = await one(`select coalesce(sum(subtotal) filter (where status<>'void'),0) invoiced, coalesce(sum(amount_received),0) received from invoices where project_id=$1`, [projectId], db);
  const actual = r2(Number(bills.billed) + Number(exp.approved) + Number(stock.n));
  const out = {
    budget: Number(p?.budget ?? 0), committed: r2(po.committed), billed: r2(bills.billed), billed_at_po_price: r2(po.billed_at_po_price), price_variance: r2(Number(bills.billed) - Number(po.billed_at_po_price)),
    open_commitment: r2(po.open_commitment), received_not_billed: r2(po.received_not_billed), expenses: r2(exp.approved), stock_issued: r2(stock.n),
    actual_cost: actual, forecast: r2(actual + Number(po.open_commitment)), cash_paid: r2(Number(paid.n) + Number(exp.reimbursed)),
    invoiced: r2(inv.invoiced), cash_received: r2(inv.received),
  };
  return { ...out, remaining_budget: r2(out.budget - out.forecast) };
}

/** Company-wide figures, same definitions as projectFinancials. */
export async function companyFinancials(companyId: string) {
  const inv = await one(`select coalesce(sum(subtotal) filter (where status<>'void'),0) invoiced, coalesce(sum(total-amount_received) filter (where status not in ('void','paid')),0) receivable from invoices where company_id=$1`, [companyId]);
  const rec = await one(`select coalesce(sum(amount),0) n from invoice_payments where company_id=$1`, [companyId]);
  const po = await one(`select coalesce(sum((pl.qty_ordered-pl.qty_billed)*pl.unit_price),0) open_commitment, coalesce(sum(pl.qty_ordered*pl.unit_price),0) committed
                        from po_lines pl join purchase_orders o on o.id=pl.po_id where o.company_id=$1 and o.status not in ('draft','cancelled')`, [companyId]);
  const bills = await one(`select coalesce(sum(subtotal),0) billed, coalesce(sum(total-amount_paid) filter (where status in ('open','partially_paid')),0) payable from vendor_bills where company_id=$1 and status<>'void'`, [companyId]);
  const paid = await one(`select coalesce(sum(amount),0) n from vendor_payments where company_id=$1`, [companyId]);
  const exp = await one(`select coalesce(sum(amount) filter (where status in ('approved','reimbursed')),0) approved, coalesce(sum(amount) filter (where status='reimbursed'),0) reimbursed,
                                coalesce(sum(amount) filter (where status='approved'),0) to_reimburse from expenses where company_id=$1`, [companyId]);
  const stock = await one(`select coalesce(sum(-qty*unit_cost),0) n from stock_movements where company_id=$1 and charge_to_project and kind in ('issue','return')`, [companyId]);
  const budget = await one(`select coalesce(sum(budget),0) n from projects where company_id=$1 and status not in ('cancelled')`, [companyId]);
  return {
    invoiced: r2(inv.invoiced), cash_received: r2(rec.n), receivable: r2(inv.receivable),
    committed: r2(po.committed), open_commitment: r2(po.open_commitment), billed: r2(bills.billed), payable: r2(bills.payable),
    actual_cost: r2(Number(bills.billed) + Number(exp.approved) + Number(stock.n)), cash_paid: r2(Number(paid.n) + Number(exp.reimbursed)),
    expenses_to_reimburse: r2(exp.to_reimburse), budget: r2(budget.n),
  };
}

export const METRIC_DEFINITIONS: { name: string; def: string }[] = [
  { name: "Invoiced revenue", def: "Sum of customer invoice amounts before GST, excluding void invoices. Recognised on the invoice date." },
  { name: "Cash received", def: "Sum of customer payments recorded against invoices (GST-inclusive, since that is the cash that arrived). Partial payments count as received." },
  { name: "Receivable", def: "Invoice totals incl. GST minus cash received, for invoices that are issued or partially paid." },
  { name: "Approved purchase commitments (open)", def: "For issued POs: Σ (ordered qty − billed qty) × PO unit price, before GST. Drops as supplier bills are recorded, so it never overlaps with actual cost." },
  { name: "Actual costs", def: "Supplier bills before GST + approved or reimbursed expenses + stock issued to projects from general stock (at average cost). Parts bought on a project's own PO are not counted again when issued." },
  { name: "Forecast cost", def: "Actual costs + open commitments. Budget remaining = budget − forecast cost." },
  { name: "Cash paid", def: "Supplier payments (incl. GST) + reimbursed expenses." },
  { name: "Received not billed", def: "Goods received but not yet billed by the supplier, at PO price. Part of open commitments, shown for accrual visibility." },
];

export function notifyIfOverBudget() { /* reserved for background job */ }
