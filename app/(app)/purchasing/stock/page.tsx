import { need, needModule, SP } from "@/lib/page";
import { q } from "@/lib/db";
import { can } from "@/lib/ctx";
import { Forbidden, PageHead, Status, Table, Card } from "@/components/ui";
import { StockForm } from "@/components/purchasing-client";
import { PurchasingTabs } from "../tabs";
import { dateTime, inr, qty } from "@/lib/format";
export const metadata = { title: "Stock" };
export default async function Page({ searchParams }: { searchParams: SP }) {
  const ctx = await need(); needModule(ctx, "purchasing");
  if (!can(ctx, "purchasing.read")) return <Forbidden what="stock" />;
  const sp = await searchParams;
  const parts = await q(`select p.*, (select coalesce(sum(pl.qty_ordered-pl.qty_received),0) from po_lines pl join purchase_orders o on o.id=pl.po_id where pl.part_id=p.id and o.status in ('issued','partially_received')) on_order
                         from parts p where p.company_id=$1 ${sp.low ? "and p.on_hand < p.reorder_level" : ""} order by (p.on_hand < p.reorder_level) desc, p.sku`, [ctx.company.id]);
  const moves = await q(`select m.*, p.sku, p.uom, pr.code project_code, u.name by_name from stock_movements m join parts p on p.id=m.part_id left join projects pr on pr.id=m.project_id left join users u on u.id=m.created_by
                         where m.company_id=$1 order by m.created_at desc limit 30`, [ctx.company.id]);
  const projects = await q(`select id, code, name from projects where company_id=$1 and status not in ('completed','cancelled') order by code`, [ctx.company.id]);
  const low = parts.filter((p) => Number(p.on_hand) < Number(p.reorder_level));
  return <div className="content">
    <PageHead title="Stock" meta="On-hand quantities change only through receipts, issues, returns and adjustments, each recorded once." />
    <PurchasingTabs ctx={ctx} current="/purchasing/stock" />
    {low.length > 0 && <div className="alert warn" role="status" style={{ marginBottom: 16 }}><strong>{low.length} part(s) below reorder level:</strong> {low.map((p) => p.sku).join(", ")}. <a className="link" href="/purchasing/stock?low=1">Show only these</a></div>}
    <Table head={["Part", "#On hand", "#On order", "#Reorder at", "#Avg cost", "Status"]}>
      {parts.map((p) => <tr key={p.id}><td><a className="row-link" href={`/purchasing/parts/${p.id}`}>{p.sku}</a><div className="subtle">{p.name}</div></td>
        <td className="num">{qty(p.on_hand)} {p.uom}</td><td className="num">{qty(p.on_order)}</td><td className="num">{qty(p.reorder_level)}</td><td className="num">{inr(p.avg_cost)}</td>
        <td>{Number(p.on_hand) < Number(p.reorder_level) ? <Status s="at_risk" text="Low stock" /> : <Status s="ok" text="OK" />}</td></tr>)}
    </Table>
    <div className="grid g2" style={{ marginTop: 16 }}>
      {can(ctx, "stores.issue") && <Card title="Issue, return or adjust"><StockForm parts={parts.map((p) => ({ value: p.id, label: `${p.sku} (${qty(p.on_hand)} on hand)` }))} projects={projects.map((p) => ({ value: p.id, label: `${p.code} ${p.name}` }))} /></Card>}
      <Card title="Recent movements"><ul className="feed">{moves.map((m) => <li key={m.id}><strong>{Number(m.qty) > 0 ? "+" : ""}{qty(m.qty)} {m.uom}</strong> {m.sku} · {m.kind}{m.project_code ? ` · ${m.project_code}` : ""}{m.note ? ` · ${m.note}` : ""}<br /><span className="subtle">{m.by_name} · {dateTime(m.created_at)}</span></li>)}</ul></Card>
    </div>
  </div>;
}
