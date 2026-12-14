import { notFound } from "next/navigation";
import { need, needModule } from "@/lib/page";
import { q, one } from "@/lib/db";
import { can } from "@/lib/ctx";
import { Forbidden, PageHead, Status, Table, Card } from "@/components/ui";
import { Form } from "@/components/client";
import { VENDOR_FIELDS } from "../fields";
import { date, inr, qty } from "@/lib/format";
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await need(); needModule(ctx, "purchasing");
  if (!can(ctx, "purchasing.read")) return <Forbidden what="vendors" />;
  const { id } = await params;
  const v = await one(`select * from vendors where id=$1 and company_id=$2`, [id, ctx.company.id]).catch(() => null);
  if (!v) notFound();
  const parts = await q(`select vp.*, p.sku, p.name from vendor_parts vp join parts p on p.id=vp.part_id where vp.vendor_id=$1 order by p.sku`, [id]);
  const pos = await q(`select po.*, p.code project_code from purchase_orders po left join projects p on p.id=po.project_id where po.vendor_id=$1 order by po.created_at desc limit 50`, [id]);
  const quotes = await q(`select qt.*, r.number rfq_number, r.pr_id from quotes qt join rfqs r on r.id=qt.rfq_id where qt.vendor_id=$1 order by qt.created_at desc limit 20`, [id]);
  const allParts = (await q(`select id, sku, name from parts where company_id=$1 order by sku`, [ctx.company.id])).map((p) => ({ value: p.id, label: `${p.sku} ${p.name}` }));
  const buyer = can(ctx, "purchasing.buy");
  return <div className="content">
    <PageHead title={v.name} crumbs={[{ href: "/purchasing/vendors", label: "Vendors" }]} meta={<>{[v.city, v.state].filter(Boolean).join(", ")}{v.gstin && ` · GSTIN ${v.gstin}`}</>} actions={<Status s={v.status} />} />
    <div className="split">
      <div className="stack">
        <Card title="Parts supplied (MOQ and lead time)">
          {parts.length === 0 ? <p className="muted">No parts recorded yet. They are added automatically when a quote is entered.</p> :
          <Table head={["Part", "Vendor SKU", "#MOQ", "#Lead time", "#Last unit price"]}>{parts.map((p) => <tr key={p.part_id}><td><a href={`/purchasing/parts/${p.part_id}`}>{p.sku}</a> <span className="subtle">{p.name}</span></td><td>{p.vendor_sku ?? "—"}</td><td className="num">{p.moq != null ? qty(p.moq) : "—"}</td><td className="num">{p.lead_time_days != null ? `${p.lead_time_days} days` : "—"}</td><td className="num">{p.last_unit_price != null ? inr(p.last_unit_price, { decimals: 2 }) : "—"}</td></tr>)}</Table>}
          {buyer && <details style={{ marginTop: 12 }}><summary>Add or update a part for this vendor</summary>
            <Form action={`/api/purchasing/vendors/${id}/parts`} submitLabel="Save" resetOnSuccess fields={[[{ name: "part_id", label: "Part", type: "select", options: allParts, required: true }, { name: "vendor_sku", label: "Vendor SKU" }],
              [{ name: "moq", label: "MOQ", type: "number" }, { name: "lead_time_days", label: "Lead time (days)", type: "number" }, { name: "last_unit_price", label: "Unit price (₹)", type: "number", step: "0.0001" }]]} /></details>}
        </Card>
        <Card title="Purchase orders">{pos.length === 0 ? <p className="muted">No purchase orders.</p> :
          <Table head={["PO", "Project", "Issued", "#Total", "Status"]}>{pos.map((p) => <tr key={p.id}><td><a href={`/purchasing/orders/${p.id}`}>{p.number}</a></td><td>{p.project_code ?? "—"}</td><td>{date(p.issue_date)}</td><td className="num">{inr(p.total)}</td><td><Status s={p.status} /></td></tr>)}</Table>}</Card>
        <Card title="Recent quotes">{quotes.length === 0 ? <p className="muted">No quotes.</p> :
          <Table head={["RFQ", "#Qty", "#Unit price", "#Lead time", "Received", "Status"]}>{quotes.map((x) => <tr key={x.id}><td><a href={`/purchasing/requests/${x.pr_id}`}>{x.rfq_number}</a></td><td className="num">{qty(x.qty)}</td><td className="num">{inr(x.unit_price, { decimals: 2 })}</td><td className="num">{x.lead_time_days ?? "—"} days</td><td>{date(x.created_at)}</td><td><Status s={x.status} /></td></tr>)}</Table>}</Card>
      </div>
      <Card title={buyer ? "Edit vendor" : "Details"}>
        {buyer ? <Form action={`/api/purchasing/vendors/${id}`} method="PATCH" initial={v} fields={VENDOR_FIELDS} /> :
          <dl className="props"><dt>Contact</dt><dd>{v.contact_name ?? "—"}</dd><dt>Email</dt><dd>{v.email ?? "—"}</dd><dt>Phone</dt><dd>{v.phone ?? "—"}</dd><dt>Capabilities</dt><dd>{v.capabilities.join(", ") || "—"}</dd><dt>Capacity</dt><dd>{v.monthly_capacity ?? "—"}</dd><dt>Terms</dt><dd>{v.payment_terms ?? "—"}</dd></dl>}
      </Card>
    </div>
  </div>;
}
