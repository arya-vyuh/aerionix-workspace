import { notFound } from "next/navigation";
import { need, needModule } from "@/lib/page";
import { q, one } from "@/lib/db";
import { can, canSeeProject } from "@/lib/ctx";
import { PageHead, Status, Table, Card } from "@/components/ui";
import { BillForm, ReceiveForm } from "@/components/purchasing-client";
import { date, dateTime, inr, qty } from "@/lib/format";
import { projectFinancials } from "@/lib/services/finance";
import { poScopeSql } from "@/lib/services/purchasing";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await need(); needModule(ctx, "purchasing");
  const { id } = await params;
  const po = await one(`select po.*, v.name vendor_name, v.city vendor_city, v.gstin vendor_gstin, u.name issued_by_name, p.code project_code, p.name project_name, p.owner_id, p.department_id, pr.number pr_number, pr.requester_id
                        from purchase_orders po join vendors v on v.id=po.vendor_id left join users u on u.id=po.issued_by left join projects p on p.id=po.project_id left join purchase_requests pr on pr.id=po.pr_id
                        where po.id=$1 and po.company_id=$2`, [id, ctx.company.id]);
  if (!po) notFound();
  const projectView = po.project_id && canSeeProject(ctx, { id: po.project_id, owner_id: po.owner_id, department_id: po.department_id });
  const sp: unknown[] = [id];
  const inScope = can(ctx, "purchasing.read") && !!(await one(`select 1 from purchase_orders po where po.id=$1 and ${poScopeSql(ctx, sp)}`, sp));
  if (!inScope && !projectView && po.requester_id !== ctx.user.id) notFound();
  const lines = await q(`select * from po_lines where po_id=$1 order by kind desc, description`, [id]);
  const receipts = await q(`select g.*, u.name by_name, (select json_agg(json_build_object('qty', l.qty_received, 'desc', pl.description)) from goods_receipt_lines l join po_lines pl on pl.id=l.po_line_id where l.receipt_id=g.id) lines
                            from goods_receipts g join users u on u.id=g.received_by where g.po_id=$1 order by g.created_at`, [id]);
  const bills = await q(`select * from vendor_bills where po_id=$1 order by bill_date`, [id]);
  const fin = po.project_id && (can(ctx, "finance.read") || po.owner_id === ctx.user.id) ? await projectFinancials(po.project_id) : null;
  const canReceive = can(ctx, "stores.receive") && ["issued", "partially_received"].includes(po.status);
  const canBill = ctx.modules.has("finance") && can(ctx, "finance.bills") && !["draft", "cancelled"].includes(po.status);
  const items = lines.filter((l) => l.kind === "item");
  const ordered = items.reduce((s, l) => s + Number(l.qty_ordered), 0), received = items.reduce((s, l) => s + Number(l.qty_received), 0);
  const billedValue = bills.filter((b) => b.status !== "void").reduce((s, b) => s + Number(b.subtotal), 0);
  const openCommit = lines.reduce((s, l) => s + (Number(l.qty_ordered) - Number(l.qty_billed)) * Number(l.unit_price), 0);

  return <div className="content">
    <PageHead title={<>Purchase order {po.number}</>} crumbs={[{ href: "/purchasing/orders", label: "Purchase orders" }]}
      meta={<span className="btn-row"><Status s={po.status} /><span>{po.vendor_name} · issued {date(po.issue_date)} by {po.issued_by_name}</span>{po.pr_number && <a className="link" href={`/purchasing/requests/${po.pr_id}`}>{po.pr_number}</a>}</span>}
      actions={<a className="btn" href={`/purchasing/orders/${id}/print`}>Print PO</a>} />
    <div className="grid g4" style={{ marginBottom: 16 }}>
      <div className="kpi"><div className="label">Ordered</div><div className="value">{qty(ordered)}</div></div>
      <div className="kpi"><div className="label">Received</div><div className="value">{qty(received)}</div></div>
      <div className="kpi"><div className="label">Outstanding</div><div className="value">{qty(ordered - received)}</div><div className="hint">units still to be delivered</div></div>
      <div className="kpi"><div className="label">Open commitment</div><div className="value">{inr(openCommit, { decimals: 0 })}</div><div className="hint">before GST; billed so far {inr(billedValue, { decimals: 0 })}</div></div>
    </div>
    <div className="split">
      <div className="stack">
        <Card title="Lines">
          <Table head={["Description", "#Ordered", "#Received", "#Outstanding", "#Billed", "#Unit price", "#Amount"]}
            foot={<><tr><td colSpan={6}>Subtotal</td><td className="num">{inr(po.subtotal)}</td></tr><tr><td colSpan={6}>GST {po.gst_rate}%</td><td className="num">{inr(po.tax)}</td></tr><tr><td colSpan={6}>Total</td><td className="num">{inr(po.total)}</td></tr></>}>
            {lines.map((l) => <tr key={l.id}><td>{l.description}{l.kind === "charge" && <span className="subtle"> (charge)</span>}</td>
              <td className="num">{qty(l.qty_ordered)} {l.uom}</td><td className="num">{l.kind === "item" ? qty(l.qty_received) : "—"}</td>
              <td className="num">{l.kind === "item" ? <strong>{qty(Number(l.qty_ordered) - Number(l.qty_received))}</strong> : "—"}</td><td className="num">{qty(l.qty_billed)}</td>
              <td className="num">{inr(l.unit_price)}</td><td className="num">{inr(Number(l.qty_ordered) * Number(l.unit_price))}</td></tr>)}
          </Table>
        </Card>
        {canReceive && <Card title="Receive goods" id="receive"><ReceiveForm poId={id} lines={items.map((l) => ({ id: l.id, description: l.description, uom: l.uom, ordered: Number(l.qty_ordered), received: Number(l.qty_received) }))} /></Card>}
        <Card title={`Deliveries (${receipts.length})`}>
          {receipts.length === 0 ? <p className="muted">Nothing received yet.</p> :
            <ul className="feed">{receipts.map((r) => <li key={r.id}><strong>{r.number}</strong> · {date(r.received_on)} · {r.by_name}{r.delivery_note ? ` · challan ${r.delivery_note}` : ""}<br />
              <span className="subtle">{(r.lines ?? []).map((l: any) => `${qty(l.qty)} × ${l.desc}`).join("; ")} · recorded {dateTime(r.created_at)}</span></li>)}</ul>}
        </Card>
        {ctx.modules.has("finance") && (can(ctx, "finance.read") || canBill) && <Card title={`Supplier bills (${bills.length})`}>
          {bills.length > 0 && <Table head={["Bill", "Date", "#Before GST", "#GST", "#Total", "#Paid", "Status"]}>
            {bills.map((b) => <tr key={b.id}><td><a className="row-link" href={`/finance/bills/${b.id}`}>{b.bill_number}</a></td><td>{date(b.bill_date)}</td><td className="num">{inr(b.subtotal)}</td><td className="num">{inr(b.tax)}</td><td className="num">{inr(b.total)}</td><td className="num">{inr(b.amount_paid)}</td><td><Status s={b.status} /></td></tr>)}
          </Table>}
          {canBill && <details style={{ marginTop: 12 }} open={bills.length === 0 && received > 0}><summary><strong>Record a supplier bill</strong></summary><div style={{ marginTop: 12 }}>
            <BillForm poId={id} gstRate={Number(po.gst_rate)} lines={lines.map((l) => ({ id: l.id, kind: l.kind, description: l.description, uom: l.uom, unit_price: Number(l.unit_price), billable: Math.max(0, (l.kind === "item" ? Number(l.qty_received) : Number(l.qty_ordered)) - Number(l.qty_billed)) }))} /></div></details>}
        </Card>}
      </div>
      <div className="stack">
        <Card title="Parties">
          <dl className="props"><dt>Buyer</dt><dd><strong>{po.legal_entity_name}</strong><br /><span className="subtle">{po.legal_entity_address}{po.legal_entity_gstin ? ` · GSTIN ${po.legal_entity_gstin}` : ""}</span></dd>
            <dt>Ship to</dt><dd>{po.ship_to}</dd><dt>Vendor</dt><dd>{po.vendor_name}<br /><span className="subtle">{po.vendor_city}</span></dd>
            <dt>Expected</dt><dd>{date(po.expected_date)}</dd><dt>Payment terms</dt><dd>{po.payment_terms ?? "—"}</dd>
            {po.project_id && <><dt>Project</dt><dd><a className="link" href={`/projects/${po.project_id}`}>{po.project_code} {po.project_name}</a></dd></>}</dl>
        </Card>
        {fin && <Card title="Project cost reconciliation">
          <dl className="props">
            <dt>PO commitments</dt><dd className="num">{inr(fin.committed)}</dd>
            <dt>Billed (actual)</dt><dd className="num">{inr(fin.billed)}</dd>
            <dt>Open commitment</dt><dd className="num">{inr(fin.open_commitment)}</dd>
            <dt>Received, not billed</dt><dd className="num">{inr(fin.received_not_billed)}</dd>
          </dl>
          <p className="subtle" style={{ marginTop: 8 }}>Billed at PO price {inr(fin.billed_at_po_price)} + open {inr(fin.open_commitment)} = {inr(fin.billed_at_po_price + fin.open_commitment)} = commitments. No amount is counted twice.</p>
        </Card>}
      </div>
    </div>
  </div>;
}
