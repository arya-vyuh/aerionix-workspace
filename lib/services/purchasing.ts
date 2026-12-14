import { PoolClient } from "pg";
import { ApiError, can, Ctx, canSeeProject, scopeOf } from "../ctx";
import { Db, nextNumber, one, q } from "../db";
import { activity, audit, idempotent, notify } from "../api";
import { createApproval } from "../approvals";
import { inr, qty as fq } from "../format";

// ---------- Quote economics ----------
export type QuoteRow = {
  id: string; vendor_id: string; vendor_name: string; qty: number; unit_price: number; freight: number; packaging: number; duties: number;
  tooling_cost: number; sample_cost: number; other_one_time: number; gst_rate: number; lead_time_days: number | null; monthly_capacity: number | null;
  moq: number | null; valid_until: string | null; payment_terms: string | null; exclusions: string | null; notes: string | null; status: string;
};
export function quoteEconomics(qt: QuoteRow, requiredQty: number) {
  const qtyQ = Number(requiredQty);
  const material = Number(qt.unit_price) * qtyQ;
  const logistics = Number(qt.freight) + Number(qt.packaging) + Number(qt.duties);
  const delivered = material + logistics; // delivered to Manipal
  const oneTime = Number(qt.tooling_cost) + Number(qt.sample_cost) + Number(qt.other_one_time);
  const total = delivered + oneTime; // excl. GST
  const monthsToFulfil = qt.monthly_capacity ? Math.ceil(qtyQ / qt.monthly_capacity) : null;
  // first delivery after lead time, then capacity-limited
  const daysToComplete = qt.lead_time_days != null && monthsToFulfil != null ? qt.lead_time_days + Math.max(0, monthsToFulfil - 1) * 30 : null;
  return {
    material, logistics, delivered, deliveredUnit: delivered / qtyQ, oneTime, total, totalUnit: total / qtyQ,
    gst: (total * Number(qt.gst_rate)) / 100, monthsToFulfil, daysToComplete,
    moqOk: qt.moq == null || qtyQ >= Number(qt.moq),
  };
}

// ---------- Visibility ----------
/** SQL predicate for purchase requests visible to ctx (alias pr). */
export function prScopeSql(ctx: Ctx, params: unknown[], alias = "pr") {
  const s = scopeOf(ctx, "purchasing.read");
  if (s.all) return "true";
  params.push(ctx.user.id);
  const parts = [`${alias}.requester_id = $${params.length}`];
  if (ctx.projectIds.length) { params.push(ctx.projectIds); parts.push(`${alias}.project_id = any($${params.length}::uuid[])`); }
  if (s.departments.length) { params.push(s.departments); parts.push(`${alias}.department_id = any($${params.length}::uuid[])`); }
  // approvers can see what they are asked to approve
  params.push(ctx.user.id);
  parts.push(`exists (select 1 from approval_steps st where st.request_id = ${alias}.approval_request_id and (st.approver_id = $${params.length} or st.delegate_id = $${params.length}))`);
  return `(${parts.join(" or ")})`;
}

/** POs (alias po) visible to the viewer: company-wide purchasing.read sees all; others see POs of their projects or PRs in their scope. */
export function poScopeSql(ctx: Ctx, params: unknown[]) {
  if (scopeOf(ctx, "purchasing.read").all || scopeOf(ctx, "stores.receive").all || scopeOf(ctx, "finance.bills").all) return "true";
  const parts: string[] = [];
  if (ctx.projectIds.length) { params.push(ctx.projectIds); parts.push(`po.project_id = any($${params.length}::uuid[])`); }
  parts.push(`exists (select 1 from purchase_requests pr where pr.id = po.pr_id and ${prScopeSql(ctx, params)})`);
  return `(${parts.join(" or ")})`;
}

export async function getPR(ctx: Ctx, id: string, db: Db = undefined as any) {
  const params: unknown[] = [id, ctx.company.id];
  const pr = await one(`select pr.*, u.name requester_name, p.name project_name, p.code project_code, p.owner_id project_owner_id, d.name department_name
                        from purchase_requests pr join users u on u.id=pr.requester_id left join projects p on p.id=pr.project_id left join departments d on d.id=pr.department_id
                        where pr.id=$1 and pr.company_id=$2 and ${prScopeSql(ctx, params)}`, params, db);
  return pr;
}

// ---------- Purchase request ----------
export async function createPR(c: PoolClient, ctx: Ctx, b: { title: string; project_id?: string | null; needed_by?: string | null; justification?: string | null; lines: { part_id?: string | null; description: string; qty: number; uom?: string; est_unit_price?: number | null }[] }) {
  if (!can(ctx, "purchasing.request")) throw new ApiError(403, "You can't raise purchase requests.");
  let deptId = ctx.employee?.department_id ?? null;
  if (b.project_id) {
    const p = await one(`select id, owner_id, department_id from projects where id=$1 and company_id=$2`, [b.project_id, ctx.company.id], c);
    if (!p || !canSeeProject(ctx, p)) throw new ApiError(422, "Pick a project you're on.", { project_id: "Not available" });
    deptId = p.department_id ?? deptId;
  }
  const number = await nextNumber(c, ctx.company.id, "pr", "PR");
  const pr = await one(`insert into purchase_requests(company_id, number, title, requester_id, project_id, department_id, needed_by, justification, status)
                        values ($1,$2,$3,$4,$5,$6,$7,$8,'submitted') returning *`,
    [ctx.company.id, number, b.title, ctx.user.id, b.project_id ?? null, deptId, b.needed_by ?? null, b.justification ?? null], c);
  for (const l of b.lines) {
    if (l.part_id) { const p = await one(`select id from parts where id=$1 and company_id=$2`, [l.part_id, ctx.company.id], c); if (!p) throw new ApiError(422, "Unknown part"); }
    await q(`insert into purchase_request_lines(pr_id, part_id, description, qty, uom, est_unit_price) values ($1,$2,$3,$4,$5,$6)`,
      [pr.id, l.part_id ?? null, l.description, l.qty, l.uom ?? "pcs", l.est_unit_price ?? null], c);
  }
  const buyers = await q(`select distinct ur.user_id from user_roles ur join roles r on r.id=ur.role_id where ur.company_id=$1 and 'purchasing.buy'=any(r.permissions)`, [ctx.company.id], c);
  await notify(c, ctx.company.id, buyers.map((x) => x.user_id), { kind: "purchase", title: `New purchase request ${number}: ${b.title}`, link: `/purchasing/requests/${pr.id}` }, { exclude: ctx.user.id });
  if (pr.project_id) await activity(c, ctx, pr.project_id, "purchase_request", pr.id, `${ctx.user.name} raised ${number}: ${b.title}`, `/purchasing/requests/${pr.id}`);
  await audit(c, ctx, "purchase_request", pr.id, "create", { number, lines: b.lines.length });
  return pr;
}

export async function createRFQ(c: PoolClient, ctx: Ctx, prId: string, b: { vendor_ids: string[]; due_date?: string | null; delivery_location?: string | null; notes?: string | null }) {
  if (!can(ctx, "purchasing.buy")) throw new ApiError(403, "Only procurement can create RFQs.");
  const pr = await one(`select * from purchase_requests where id=$1 and company_id=$2 for update`, [prId, ctx.company.id], c);
  if (!pr) throw new ApiError(404, "Purchase request not found.");
  if (!["submitted", "sourcing"].includes(pr.status)) throw new ApiError(409, `Can't start an RFQ while the request is ${pr.status}.`);
  const vs = await q(`select id from vendors where id = any($1::uuid[]) and company_id=$2`, [b.vendor_ids, ctx.company.id], c);
  if (vs.length !== b.vendor_ids.length || !vs.length) throw new ApiError(422, "Pick at least one vendor.", { vendor_ids: "Pick at least one vendor" });
  const number = await nextNumber(c, ctx.company.id, "rfq", "RFQ");
  const rfq = await one(`insert into rfqs(company_id, number, pr_id, delivery_location, due_date, notes, created_by) values ($1,$2,$3,coalesce($4,'Manipal, Karnataka'),$5,$6,$7) returning *`,
    [ctx.company.id, number, prId, b.delivery_location ?? null, b.due_date ?? null, b.notes ?? null, ctx.user.id], c);
  await q(`update purchase_requests set status='sourcing' where id=$1`, [prId], c);
  await audit(c, ctx, "rfq", rfq.id, "create", { number, vendors: b.vendor_ids });
  return rfq;
}

export type QuoteInput = {
  vendor_id: string; unit_price: number; qty?: number | null; freight?: number; packaging?: number; duties?: number; tooling_cost?: number; sample_cost?: number;
  other_one_time?: number; gst_rate?: number; lead_time_days?: number | null; monthly_capacity?: number | null; moq?: number | null; valid_until?: string | null;
  payment_terms?: string | null; exclusions?: string | null; notes?: string | null;
};
export async function upsertQuote(c: PoolClient, ctx: Ctx, rfqId: string, b: QuoteInput) {
  if (!can(ctx, "purchasing.buy")) throw new ApiError(403, "Only procurement can enter quotes.");
  const rfq = await one(`select r.*, (select sum(qty) from purchase_request_lines where pr_id=r.pr_id) req_qty from rfqs r where r.id=$1 and r.company_id=$2 for update`, [rfqId, ctx.company.id], c);
  if (!rfq) throw new ApiError(404, "RFQ not found.");
  if (!["open", "evaluating"].includes(rfq.status)) throw new ApiError(409, "This RFQ is closed for new quotes.");
  const v = await one(`select id from vendors where id=$1 and company_id=$2`, [b.vendor_id, ctx.company.id], c);
  if (!v) throw new ApiError(422, "Unknown vendor", { vendor_id: "Unknown vendor" });
  const row = await one(`insert into quotes(company_id, rfq_id, vendor_id, qty, unit_price, freight, packaging, duties, tooling_cost, sample_cost, other_one_time, gst_rate,
                           lead_time_days, monthly_capacity, moq, valid_until, payment_terms, exclusions, notes)
                         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
                         on conflict (rfq_id, vendor_id) do update set qty=excluded.qty, unit_price=excluded.unit_price, freight=excluded.freight, packaging=excluded.packaging,
                           duties=excluded.duties, tooling_cost=excluded.tooling_cost, sample_cost=excluded.sample_cost, other_one_time=excluded.other_one_time, gst_rate=excluded.gst_rate,
                           lead_time_days=excluded.lead_time_days, monthly_capacity=excluded.monthly_capacity, moq=excluded.moq, valid_until=excluded.valid_until,
                           payment_terms=excluded.payment_terms, exclusions=excluded.exclusions, notes=excluded.notes
                         returning *`,
    [ctx.company.id, rfqId, b.vendor_id, b.qty ?? rfq.req_qty, b.unit_price, b.freight ?? 0, b.packaging ?? 0, b.duties ?? 0, b.tooling_cost ?? 0, b.sample_cost ?? 0,
      b.other_one_time ?? 0, b.gst_rate ?? 18, b.lead_time_days ?? null, b.monthly_capacity ?? null, b.moq ?? null, b.valid_until ?? null, b.payment_terms ?? null, b.exclusions ?? null, b.notes ?? null], c);
  await q(`update rfqs set status='evaluating' where id=$1 and status='open'`, [rfqId], c);
  await audit(c, ctx, "quote", row.id, "upsert", { vendor_id: b.vendor_id, unit_price: b.unit_price });
  return row;
}

/** Procurement selects a quote; this routes it to approval with the total delivered cost incl. one-time charges. */
export async function selectQuote(c: PoolClient, ctx: Ctx, rfqId: string, quoteId: string, reason?: string | null) {
  if (!can(ctx, "purchasing.buy")) throw new ApiError(403, "Only procurement can select quotes.");
  const rfq = await one(`select * from rfqs where id=$1 and company_id=$2 for update`, [rfqId, ctx.company.id], c);
  if (!rfq) throw new ApiError(404, "RFQ not found.");
  if (rfq.status !== "evaluating") throw new ApiError(409, rfq.status === "awarded" ? "A quote is already selected and awaiting approval or approved." : "Add quotes before selecting.");
  const qt = await one(`select qt.*, v.name vendor_name from quotes qt join vendors v on v.id=qt.vendor_id where qt.id=$1 and qt.rfq_id=$2`, [quoteId, rfqId], c);
  if (!qt) throw new ApiError(404, "Quote not found.");
  const pr = await one(`select * from purchase_requests where id=$1 for update`, [rfq.pr_id], c);
  const reqQty = (await one(`select sum(qty) n from purchase_request_lines where pr_id=$1`, [pr.id], c)).n;
  const econ = quoteEconomics(qt, reqQty);
  if (!econ.moqOk) throw new ApiError(422, `Quantity ${fq(reqQty)} is below this vendor's MOQ of ${fq(qt.moq)}.`);
  await q(`update quotes set status = case when id=$2 then 'selected' else 'received' end where rfq_id=$1`, [rfqId, quoteId], c);
  await q(`update rfqs set status='awarded' where id=$1`, [rfqId], c);
  const title = `${pr.number}: ${pr.title} from ${qt.vendor_name} (${inr(econ.total, { decimals: 0 })} delivered incl. one-time)`;
  let ar;
  if (pr.approval_request_id) {
    const prev = await one(`select status from approval_requests where id=$1`, [pr.approval_request_id], c);
    if (prev?.status === "rejected") {
      // Resubmission keeps full history on the same approval record.
      const { resubmitApproval } = await import("../approvals");
      await q(`update approval_requests set title=$2 where id=$1`, [pr.approval_request_id, title], c);
      if ((await one(`select requester_id from approval_requests where id=$1`, [pr.approval_request_id], c)).requester_id !== ctx.user.id)
        throw new ApiError(403, "Only the buyer who submitted it can resubmit.");
      await resubmitApproval(c, ctx, pr.approval_request_id, reason ?? `Resubmitted with ${qt.vendor_name}`, econ.total);
      ar = { id: pr.approval_request_id };
    }
  }
  if (!ar) {
    ar = await createApproval(c, ctx, { kind: "purchase", entityType: "purchase_request", entityId: pr.id, title, amount: econ.total, link: `/purchasing/requests/${pr.id}`, departmentId: pr.department_id, projectId: pr.project_id });
    await q(`update purchase_requests set approval_request_id=$2 where id=$1`, [pr.id, ar.id], c);
  }
  await q(`update purchase_requests set status='pending_approval' where id=$1`, [pr.id], c);
  if (reason) await q(`insert into approval_events(request_id, actor_id, action, comment) values ($1,$2,'note',$3)`, [ar.id, ctx.user.id, `Selection rationale: ${reason}`], c);
  await audit(c, ctx, "rfq", rfqId, "select_quote", { quote_id: quoteId, total: econ.total });
  return { approval_request_id: ar.id, total: econ.total };
}

/** Issue a PO from the approved, selected quote, in the legal entity's name. */
export async function issuePO(c: PoolClient, ctx: Ctx, prId: string, b: { expected_date?: string | null; ship_to?: string | null }) {
  if (!can(ctx, "purchasing.buy")) throw new ApiError(403, "Only a buyer can issue purchase orders.");
  const pr = await one(`select * from purchase_requests where id=$1 and company_id=$2 for update`, [prId, ctx.company.id], c);
  if (!pr) throw new ApiError(404, "Purchase request not found.");
  const existing = await one(`select id, number from purchase_orders where pr_id=$1 and status<>'cancelled'`, [prId], c);
  if (existing) return { ...existing, replayed: true };
  if (pr.status !== "approved") throw new ApiError(409, "This request needs an approved quote before a PO can be issued.");
  const ar = await one(`select status from approval_requests where id=$1`, [pr.approval_request_id], c);
  if (ar?.status !== "approved") throw new ApiError(409, "Approval is not complete.");
  const qt = await one(`select qt.*, v.name vendor_name, v.payment_terms vendor_terms from quotes qt join rfqs r on r.id=qt.rfq_id join vendors v on v.id=qt.vendor_id
                        where r.pr_id=$1 and qt.status='selected' limit 1`, [prId], c);
  if (!qt) throw new ApiError(409, "No selected quote.");
  const line = await one(`select * from purchase_request_lines where pr_id=$1 order by id limit 1`, [prId], c);
  const reqQty = (await one(`select sum(qty) n from purchase_request_lines where pr_id=$1`, [prId], c)).n;
  const number = await nextNumber(c, ctx.company.id, "po", "PO");
  const co = ctx.company;
  const shipTo = b.ship_to ?? `${co.legal_name}, ${co.legal_address ?? "Manipal, Karnataka"}`;
  const expected = b.expected_date ?? (qt.lead_time_days ? new Date(Date.now() + qt.lead_time_days * 86400000).toISOString().slice(0, 10) : null);
  const po = await one(`insert into purchase_orders(company_id, number, pr_id, quote_id, vendor_id, project_id, legal_entity_name, legal_entity_address, legal_entity_gstin, ship_to,
                           status, issue_date, expected_date, gst_rate, payment_terms, issued_by)
                         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'issued',current_date,$11,$12,$13,$14) returning *`,
    [co.id, number, prId, qt.id, qt.vendor_id, pr.project_id, co.legal_name, co.legal_address, co.gstin, shipTo, expected, qt.gst_rate, qt.payment_terms ?? qt.vendor_terms, ctx.user.id], c);
  const lines: [string, string | null, string, number, number, string][] = [["item", line.part_id, line.description, reqQty, qt.unit_price, line.uom]];
  const logistics = Number(qt.freight) + Number(qt.packaging) + Number(qt.duties);
  if (logistics > 0) lines.push(["charge", null, "Freight, packaging and duties to Manipal", 1, logistics, "lot"]);
  if (Number(qt.tooling_cost) > 0) lines.push(["charge", null, "Tooling (one-time)", 1, qt.tooling_cost, "lot"]);
  if (Number(qt.sample_cost) > 0) lines.push(["charge", null, "Samples / first article (one-time)", 1, qt.sample_cost, "lot"]);
  if (Number(qt.other_one_time) > 0) lines.push(["charge", null, "Other one-time charges", 1, qt.other_one_time, "lot"]);
  let subtotal = 0;
  for (const [kind, part, desc, qn, price, uom] of lines) {
    await q(`insert into po_lines(po_id, kind, part_id, description, qty_ordered, unit_price, uom) values ($1,$2,$3,$4,$5,$6,$7)`, [po.id, kind, part, desc, qn, price, uom], c);
    subtotal += Number(qn) * Number(price);
  }
  subtotal = Math.round(subtotal * 100) / 100;
  const tax = Math.round(subtotal * Number(qt.gst_rate)) / 100;
  await q(`update purchase_orders set subtotal=$2, tax=$3, total=$4 where id=$1`, [po.id, subtotal, tax, subtotal + tax], c);
  await q(`update purchase_requests set status='ordered' where id=$1`, [prId], c);
  if (line.part_id) await q(`insert into vendor_parts(vendor_id, part_id, moq, lead_time_days, last_unit_price) values ($1,$2,$3,$4,$5)
                             on conflict (vendor_id, part_id) do update set last_unit_price=excluded.last_unit_price, lead_time_days=excluded.lead_time_days, moq=coalesce(excluded.moq, vendor_parts.moq)`,
    [qt.vendor_id, line.part_id, qt.moq, qt.lead_time_days, qt.unit_price], c);
  const proj = pr.project_id ? await one(`select owner_id from projects where id=$1`, [pr.project_id], c) : null;
  await notify(c, co.id, [pr.requester_id, proj?.owner_id], { kind: "purchase", title: `PO ${number} issued to ${qt.vendor_name}`, body: `${fq(reqQty)} ${line.uom} · ${inr(subtotal + tax)} incl. GST`, link: `/purchasing/orders/${po.id}` }, { exclude: ctx.user.id });
  if (pr.project_id) await activity(c, ctx, pr.project_id, "purchase_order", po.id, `PO ${number} issued to ${qt.vendor_name} for ${fq(reqQty)} ${line.uom}`, `/purchasing/orders/${po.id}`);
  await audit(c, ctx, "purchase_order", po.id, "issue", { number, vendor: qt.vendor_name, subtotal, tax, legal_entity: co.legal_name });
  return { id: po.id, number };
}

/** Receive goods against a PO. Idempotent: a retried request with the same key changes nothing. */
export async function receiveGoods(c: PoolClient, ctx: Ctx, poId: string, key: string | null, b: { received_on: string; delivery_note?: string | null; notes?: string | null; lines: { po_line_id: string; qty_received: number; qty_rejected?: number }[] }) {
  if (!can(ctx, "stores.receive")) throw new ApiError(403, "Only stores can receive goods.");
  return idempotent(c, ctx, "goods_receipt", key, async () => {
    const po = await one(`select po.*, v.name vendor_name from purchase_orders po join vendors v on v.id=po.vendor_id where po.id=$1 and po.company_id=$2 for update of po`, [poId, ctx.company.id], c);
    if (!po) throw new ApiError(404, "Purchase order not found.");
    if (!["issued", "partially_received"].includes(po.status)) throw new ApiError(409, `This PO is ${po.status}; nothing more can be received.`);
    const accepted = b.lines.filter((l) => l.qty_received > 0);
    if (!accepted.length) throw new ApiError(422, "Enter a received quantity on at least one line.");
    const number = await nextNumber(c, ctx.company.id, "grn", "GRN");
    const grn = await one(`insert into goods_receipts(company_id, number, po_id, received_on, received_by, delivery_note, notes, idempotency_key) values ($1,$2,$3,$4,$5,$6,$7,$8) returning *`,
      [ctx.company.id, number, poId, b.received_on, ctx.user.id, b.delivery_note ?? null, b.notes ?? null, key], c);
    const summary: string[] = [];
    for (const l of accepted) {
      const pl = await one(`select * from po_lines where id=$1 and po_id=$2 for update`, [l.po_line_id, poId], c);
      if (!pl) throw new ApiError(422, "Line doesn't belong to this PO.");
      if (pl.kind !== "item") throw new ApiError(422, "Charges aren't received into stock.");
      const outstanding = Number(pl.qty_ordered) - Number(pl.qty_received);
      if (l.qty_received > outstanding) throw new ApiError(409, `Only ${fq(outstanding)} ${pl.uom} outstanding on "${pl.description}". You entered ${fq(l.qty_received)}.`);
      await q(`update po_lines set qty_received = qty_received + $2 where id=$1`, [pl.id, l.qty_received], c);
      await q(`insert into goods_receipt_lines(receipt_id, po_line_id, qty_received, qty_rejected) values ($1,$2,$3,$4)`, [grn.id, pl.id, l.qty_received, l.qty_rejected ?? 0], c);
      if (pl.part_id) {
        await q(`insert into stock_movements(company_id, part_id, qty, kind, unit_cost, project_id, ref_type, ref_id, idempotency_key, created_by, note)
                 values ($1,$2,$3,'receipt',$4,$5,'goods_receipt',$6,$7,$8,$9)`,
          [ctx.company.id, pl.part_id, l.qty_received, pl.unit_price, po.project_id, grn.id, `${key}:${pl.id}`, ctx.user.id, `${number} against ${po.number}`], c);
        await q(`update parts set avg_cost = case when on_hand + $2 > 0 then (on_hand*avg_cost + $2*$3)/(on_hand+$2) else $3 end, on_hand = on_hand + $2 where id=$1`,
          [pl.part_id, l.qty_received, pl.unit_price], c);
      }
      summary.push(`${fq(l.qty_received)} ${pl.uom} of ${pl.description} (${fq(outstanding - l.qty_received)} outstanding)`);
    }
    const rem = await one(`select coalesce(sum(qty_ordered - qty_received),0) n from po_lines where po_id=$1 and kind='item'`, [poId], c);
    const status = Number(rem.n) === 0 ? "received" : "partially_received";
    await q(`update purchase_orders set status=$2 where id=$1`, [poId, status], c);
    const pr = po.pr_id ? await one(`select requester_id from purchase_requests where id=$1`, [po.pr_id], c) : null;
    const proj = po.project_id ? await one(`select owner_id from projects where id=$1`, [po.project_id], c) : null;
    const fin = await q(`select distinct ur.user_id from user_roles ur join roles r on r.id=ur.role_id where ur.company_id=$1 and 'finance.bills'=any(r.permissions)`, [ctx.company.id], c);
    await notify(c, ctx.company.id, [proj?.owner_id, pr?.requester_id, ...fin.map((f) => f.user_id)], { kind: "delivery", title: `Delivery received on ${po.number} (${po.vendor_name})`, body: summary.join("; "), link: `/purchasing/orders/${poId}` }, { exclude: ctx.user.id });
    if (po.project_id) await activity(c, ctx, po.project_id, "goods_receipt", grn.id, `Received ${summary.join("; ")} on ${po.number}`, `/purchasing/orders/${poId}`);
    await audit(c, ctx, "goods_receipt", grn.id, "create", { po: po.number, lines: accepted });
    return { id: grn.id, number, po_status: status, outstanding: Number(rem.n) };
  });
}

/** Issue stock to a project (or adjust). Idempotent. */
export async function moveStock(c: PoolClient, ctx: Ctx, key: string | null, b: { part_id: string; qty: number; kind: "issue" | "return" | "adjustment"; project_id?: string | null; note?: string | null }) {
  if (!can(ctx, "stores.issue")) throw new ApiError(403, "Only stores can issue or adjust stock.");
  return idempotent(c, ctx, "stock_move", key, async () => {
    const part = await one(`select * from parts where id=$1 and company_id=$2 for update`, [b.part_id, ctx.company.id], c);
    if (!part) throw new ApiError(404, "Part not found.");
    const signed = b.kind === "issue" ? -Math.abs(b.qty) : b.kind === "return" ? Math.abs(b.qty) : b.qty;
    if (Number(part.on_hand) + signed < 0) throw new ApiError(409, `Only ${fq(part.on_hand)} ${part.uom} in stock.`);
    if (b.kind !== "adjustment" && !b.project_id) throw new ApiError(422, "Choose the project.", { project_id: "Required" });
    let charge = false;
    if (b.project_id) {
      const p = await one(`select id from projects where id=$1 and company_id=$2`, [b.project_id, ctx.company.id], c);
      if (!p) throw new ApiError(422, "Unknown project");
      // Avoid double counting: stock bought on this project's own PO is already in its cost via the supplier bill.
      const own = await one(`select 1 from po_lines pl join purchase_orders po on po.id=pl.po_id where po.project_id=$1 and pl.part_id=$2 and po.status<>'cancelled' limit 1`, [b.project_id, b.part_id], c);
      charge = !own;
    }
    const m = await one(`insert into stock_movements(company_id, part_id, qty, kind, unit_cost, project_id, charge_to_project, idempotency_key, created_by, note)
                         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning *`,
      [ctx.company.id, b.part_id, signed, b.kind, part.avg_cost, b.project_id ?? null, charge, key, ctx.user.id, b.note ?? null], c);
    await q(`update parts set on_hand = on_hand + $2 where id=$1`, [b.part_id, signed], c);
    if (b.project_id) await activity(c, ctx, b.project_id, "stock", m.id, `${b.kind === "issue" ? "Issued" : "Returned"} ${fq(Math.abs(signed))} ${part.uom} ${part.name}${charge ? "" : " (cost already on project PO)"}`, `/purchasing/parts/${part.id}`);
    const after = Number(part.on_hand) + signed;
    if (after < Number(part.reorder_level)) {
      const buyers = await q(`select distinct ur.user_id from user_roles ur join roles r on r.id=ur.role_id where ur.company_id=$1 and 'purchasing.buy'=any(r.permissions)`, [ctx.company.id], c);
      await notify(c, ctx.company.id, buyers.map((x) => x.user_id), { kind: "low_stock", title: `Low stock: ${part.sku} ${part.name}`, body: `${fq(after)} ${part.uom} left (reorder at ${fq(part.reorder_level)})`, link: `/purchasing/parts/${part.id}` });
    }
    await audit(c, ctx, "stock_movement", m.id, b.kind, { part: part.sku, qty: signed, project_id: b.project_id });
    return { id: m.id, on_hand: after };
  });
}
