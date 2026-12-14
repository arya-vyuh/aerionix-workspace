import { notFound } from "next/navigation";
import { need, needModule } from "@/lib/page";
import { q, one } from "@/lib/db";
import { can } from "@/lib/ctx";
import { PageHead, Status, Table, Card, Forbidden } from "@/components/ui";
import { Form } from "@/components/client";
import { financeCompanyWide } from "../../tabs";
import { date, inr, todayIST } from "@/lib/format";
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await need(); needModule(ctx, "finance");
  if (!financeCompanyWide(ctx)) return <Forbidden what="customer invoices" />;
  const { id } = await params;
  const inv = await one(`select i.*, c.name customer, p.code project_code, p.name project_name from invoices i left join crm_companies c on c.id=i.crm_company_id left join projects p on p.id=i.project_id where i.id=$1 and i.company_id=$2`, [id, ctx.company.id]).catch(() => null);
  if (!inv) notFound();
  const pays = await q(`select ip.*, u.name by_name from invoice_payments ip left join users u on u.id=ip.created_by where invoice_id=$1 order by received_on, created_at`, [id]);
  const outstanding = Number(inv.total) - Number(inv.amount_received);
  return <div className="content">
    <PageHead title={`Invoice ${inv.number}`} crumbs={[{ href: "/finance/invoices", label: "Invoices" }]} meta={<>{inv.customer ?? "No customer"} · issued {date(inv.issue_date)}</>} actions={<Status s={inv.status} />} />
    <div className="split">
      <div className="stack">
        <Card title="Amounts"><dl className="props">
          <dt>Issued by</dt><dd>{ctx.company.legal_name}</dd>
          {inv.project_id && <><dt>Project</dt><dd><a href={`/projects/${inv.project_id}?tab=costs`}>{inv.project_code} {inv.project_name}</a></dd></>}
          <dt>Amount excl. GST</dt><dd>{inr(inv.subtotal)}</dd><dt>GST ({Number(inv.gst_rate)}%)</dt><dd>{inr(inv.tax)}</dd><dt>Total</dt><dd><strong>{inr(inv.total)}</strong></dd>
          <dt>Received</dt><dd>{inr(inv.amount_received)}</dd><dt>Outstanding</dt><dd><strong>{inr(outstanding)}</strong></dd>
          <dt>Due</dt><dd>{date(inv.due_date)}</dd>{inv.description && <><dt>Description</dt><dd>{inv.description}</dd></>}
        </dl></Card>
        <Card title="Payments received">{pays.length === 0 ? <p className="muted">No payments yet.</p> :
          <Table head={["Date", "#Amount", "Method", "Reference", "Recorded by"]}>{pays.map((p) => <tr key={p.id}><td>{date(p.received_on)}</td><td className="num">{inr(p.amount)}</td><td>{p.method ?? "—"}</td><td>{p.reference ?? "—"}</td><td>{p.by_name}</td></tr>)}</Table>}</Card>
      </div>
      {can(ctx, "finance.write") && outstanding > 0 && inv.status !== "void" && <Card title="Record a payment">
        <Form action={`/api/finance/invoices/${id}/payments`} idempotent submitLabel="Record payment" resetOnSuccess initial={{ received_on: todayIST(), amount: outstanding }}
          fields={[{ name: "amount", label: "Amount received (₹, incl. GST)", type: "number", step: "0.01", required: true, help: `Up to ${inr(outstanding)}. Partial payments are fine.` },
            { name: "received_on", label: "Received on", type: "date", required: true }, { name: "method", label: "Method", type: "select", options: ["NEFT", "RTGS", "UPI", "Cheque", "Cash"].map((m) => ({ value: m, label: m })) }, { name: "reference", label: "Reference / UTR" }]} />
      </Card>}
    </div>
  </div>;
}
