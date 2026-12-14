import { notFound } from "next/navigation";
import { need, needModule } from "@/lib/page";
import { q, one } from "@/lib/db";
import { can } from "@/lib/ctx";
import { PageHead, Status, Table, Card, Forbidden } from "@/components/ui";
import { Form } from "@/components/client";
import { financeCompanyWide } from "../../tabs";
import { date, inr, qty, todayIST } from "@/lib/format";
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await need(); needModule(ctx, "finance");
  if (!financeCompanyWide(ctx)) return <Forbidden what="supplier bills" />;
  const { id } = await params;
  const b = await one(`select b.*, v.name vendor, po.number po_number, p.code project_code from vendor_bills b join vendors v on v.id=b.vendor_id left join purchase_orders po on po.id=b.po_id left join projects p on p.id=b.project_id where b.id=$1 and b.company_id=$2`, [id, ctx.company.id]).catch(() => null);
  if (!b) notFound();
  const lines = await q(`select * from vendor_bill_lines where bill_id=$1`, [id]);
  const pays = await q(`select vp.*, u.name by_name from vendor_payments vp left join users u on u.id=vp.created_by where bill_id=$1 order by paid_on, created_at`, [id]);
  const due = Number(b.total) - Number(b.amount_paid);
  return <div className="content">
    <PageHead title={`Bill ${b.bill_number}`} crumbs={[{ href: "/finance/bills", label: "Supplier bills" }]} meta={<>{b.vendor} · {b.po_id ? <a href={`/purchasing/orders/${b.po_id}`}>{b.po_number}</a> : "no PO"}{b.project_code && ` · ${b.project_code}`}</>} actions={<Status s={b.status} />} />
    <div className="split">
      <div className="stack">
        <Card title="Lines"><Table head={["Description", "#Qty", "#Unit price", "#Amount"]} foot={<><tr><td colSpan={3}>Subtotal (excl. GST)</td><td className="num">{inr(b.subtotal)}</td></tr><tr><td colSpan={3}>GST</td><td className="num">{inr(b.tax)}</td></tr><tr><td colSpan={3}><strong>Total</strong></td><td className="num"><strong>{inr(b.total)}</strong></td></tr></>}>
          {lines.map((l) => <tr key={l.id}><td>{l.description}</td><td className="num">{qty(l.qty)}</td><td className="num">{inr(l.unit_price, { decimals: 2 })}</td><td className="num">{inr(l.amount)}</td></tr>)}</Table></Card>
        <Card title="Payments made">{pays.length === 0 ? <p className="muted">Nothing paid yet. {inr(due)} outstanding{b.due_date ? `, due ${date(b.due_date)}` : ""}.</p> :
          <Table head={["Date", "#Amount", "Method", "Reference", "Recorded by"]}>{pays.map((p) => <tr key={p.id}><td>{date(p.paid_on)}</td><td className="num">{inr(p.amount)}</td><td>{p.method ?? "—"}</td><td>{p.reference ?? "—"}</td><td>{p.by_name}</td></tr>)}</Table>}</Card>
      </div>
      {can(ctx, "finance.bills") && due > 0 && <Card title="Record a payment">
        <Form action={`/api/finance/bills/${id}/payments`} idempotent submitLabel="Record payment" resetOnSuccess initial={{ paid_on: todayIST(), amount: due }}
          fields={[{ name: "amount", label: "Amount paid (₹, incl. GST)", type: "number", step: "0.01", required: true, help: `Up to ${inr(due)}.` }, { name: "paid_on", label: "Paid on", type: "date", required: true },
            { name: "method", label: "Method", type: "select", options: ["NEFT", "RTGS", "UPI", "Cheque"].map((m) => ({ value: m, label: m })) }, { name: "reference", label: "Reference / UTR" }]} />
      </Card>}
    </div>
  </div>;
}
