import { need, needModule } from "@/lib/page";
import { q } from "@/lib/db";
import { can } from "@/lib/ctx";
import { Forbidden, PageHead, Empty } from "@/components/ui";
import { PurchasingTabs } from "../tabs";
import { date, qty } from "@/lib/format";
export const metadata = { title: "Receive goods" };
/** Phone-friendly list of POs awaiting delivery. */
export default async function Page() {
  const ctx = await need(); needModule(ctx, "purchasing");
  if (!can(ctx, "stores.receive")) return <Forbidden what="goods receipt" />;
  const rows = await q(`select po.id, po.number, po.expected_date, v.name vendor, sum(pl.qty_ordered - pl.qty_received) outstanding, string_agg(pl.description, ', ') items
                        from purchase_orders po join vendors v on v.id=po.vendor_id join po_lines pl on pl.po_id=po.id and pl.kind='item'
                        where po.company_id=$1 and po.status in ('issued','partially_received') group by po.id, v.name order by po.expected_date nulls last`, [ctx.company.id]);
  return <div className="content">
    <PageHead title="Receive goods" meta="Pick the purchase order that arrived. Quantities are checked against what's outstanding." />
    <PurchasingTabs ctx={ctx} current="/purchasing/receive" />
    {rows.length === 0 ? <Empty title="Nothing awaiting delivery" /> :
      <div className="grid g3">{rows.map((r) => <a key={r.id} className="kpi" href={`/purchasing/orders/${r.id}#receive`}>
        <div className="label">{r.vendor} · expected {date(r.expected_date)}</div><div className="value" style={{ fontSize: 18 }}>{r.number}</div>
        <div className="hint">{qty(r.outstanding)} outstanding · {r.items}</div></a>)}</div>}
  </div>;
}
