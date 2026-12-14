import { notFound } from "next/navigation";
import { need, needModule } from "@/lib/page";
import { q, one } from "@/lib/db";
import { can } from "@/lib/ctx";
import { Forbidden, PageHead, Status, Table, Card, Kpi } from "@/components/ui";
import { Form } from "@/components/client";
import { PART_FIELDS } from "../../vendors/fields";
import { date, dateTime, inr, qty, label } from "@/lib/format";
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await need(); needModule(ctx, "purchasing");
  if (!can(ctx, "purchasing.read")) return <Forbidden what="parts" />;
  const { id } = await params;
  const p = await one(`select * from parts where id=$1 and company_id=$2`, [id, ctx.company.id]).catch(() => null);
  if (!p) notFound();
  const vendors = await q(`select vp.*, v.name, v.status from vendor_parts vp join vendors v on v.id=vp.vendor_id where vp.part_id=$1 order by vp.last_unit_price nulls last`, [id]);
  const open = await q(`select o.id, o.number, o.expected_date, v.name vendor, pl.qty_ordered, pl.qty_received from po_lines pl join purchase_orders o on o.id=pl.po_id join vendors v on v.id=o.vendor_id
                        where pl.part_id=$1 and o.status in ('issued','partially_received') order by o.expected_date nulls last`, [id]);
  const moves = await q(`select m.*, pr.code project_code, u.name by_name from stock_movements m left join projects pr on pr.id=m.project_id left join users u on u.id=m.created_by where m.part_id=$1 order by m.created_at desc limit 50`, [id]);
  const onOrder = open.reduce((s, o) => s + Number(o.qty_ordered) - Number(o.qty_received), 0);
  const low = Number(p.on_hand) < Number(p.reorder_level);
  const editor = can(ctx, "purchasing.buy") || can(ctx, "stores.issue");
  return <div className="content">
    <PageHead title={`${p.sku} ${p.name}`} crumbs={[{ href: "/purchasing/parts", label: "Parts" }]} meta={[p.category, p.material].filter(Boolean).join(" · ")} actions={low ? <Status s="at_risk" text="Low stock" /> : <Status s="ok" text="Stock OK" />} />
    <section className="grid g4" aria-label="Stock position">
      <Kpi label="On hand" value={`${qty(p.on_hand)} ${p.uom}`} href="/purchasing/stock" />
      <Kpi label="On order (outstanding)" value={qty(onOrder)} href="#open-orders" />
      <Kpi label="Reorder level" value={qty(p.reorder_level)} href="#edit" />
      <Kpi label="Average cost" value={inr(p.avg_cost, { decimals: 2 })} href="#movements" hint="Weighted, updated on each receipt" />
    </section>
    <div className="split" style={{ marginTop: 16 }}>
      <div className="stack">
        <Card title="Vendors" id="vendors">{vendors.length === 0 ? <p className="muted">No vendor supplies this part yet.</p> :
          <Table head={["Vendor", "#MOQ", "#Lead time", "#Last price", "Status"]}>{vendors.map((v) => <tr key={v.vendor_id}><td><a href={`/purchasing/vendors/${v.vendor_id}`}>{v.name}</a></td><td className="num">{v.moq != null ? qty(v.moq) : "—"}</td><td className="num">{v.lead_time_days != null ? `${v.lead_time_days} days` : "—"}</td><td className="num">{v.last_unit_price != null ? inr(v.last_unit_price, { decimals: 2 }) : "—"}</td><td><Status s={v.status} /></td></tr>)}</Table>}</Card>
        <Card title="Open purchase orders" id="open-orders">{open.length === 0 ? <p className="muted">Nothing on order.</p> :
          <Table head={["PO", "Vendor", "Expected", "#Ordered", "#Received", "#Outstanding"]}>{open.map((o) => <tr key={o.id + o.qty_ordered}><td><a href={`/purchasing/orders/${o.id}`}>{o.number}</a></td><td>{o.vendor}</td><td>{date(o.expected_date)}</td><td className="num">{qty(o.qty_ordered)}</td><td className="num">{qty(o.qty_received)}</td><td className="num"><strong>{qty(Number(o.qty_ordered) - Number(o.qty_received))}</strong></td></tr>)}</Table>}</Card>
        <Card title="Stock movements" id="movements">{moves.length === 0 ? <p className="muted">No movements yet.</p> :
          <Table head={["When", "Type", "#Qty", "#Unit cost", "Project", "Note", "By"]}>{moves.map((m) => <tr key={m.id}><td>{dateTime(m.created_at)}</td><td>{label(m.kind)}</td><td className="num">{Number(m.qty) > 0 ? "+" : ""}{qty(m.qty)}</td><td className="num">{inr(m.unit_cost, { decimals: 2 })}</td><td>{m.project_code ?? "—"}</td><td>{m.note ?? "—"}</td><td>{m.by_name}</td></tr>)}</Table>}</Card>
      </div>
      <Card title={editor ? "Edit part" : "Details"} id="edit">{editor ? <Form action={`/api/purchasing/parts/${id}`} method="PATCH" initial={p} fields={PART_FIELDS} /> : <p>{p.description ?? "No description."}</p>}</Card>
    </div>
  </div>;
}
