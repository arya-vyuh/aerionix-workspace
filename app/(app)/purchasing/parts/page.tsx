import { need, needModule, SP } from "@/lib/page";
import { q } from "@/lib/db";
import { can } from "@/lib/ctx";
import { Forbidden, PageHead, Table, Empty } from "@/components/ui";
import { FilterBar } from "@/components/client";
import { PurchasingTabs } from "../tabs";
import { inr, qty } from "@/lib/format";
export const metadata = { title: "Parts" };
export default async function Page({ searchParams }: { searchParams: SP }) {
  const ctx = await need(); needModule(ctx, "purchasing");
  if (!can(ctx, "purchasing.read")) return <Forbidden what="parts" />;
  const sp = await searchParams;
  const params: unknown[] = [ctx.company.id]; let where = "p.company_id=$1";
  if (sp.q) { params.push(`%${sp.q}%`); where += ` and (p.sku ilike $${params.length} or p.name ilike $${params.length} or p.category ilike $${params.length})`; }
  const rows = await q(`select p.*, (select count(*)::int from vendor_parts vp where vp.part_id=p.id) vendors,
      (select min(lead_time_days) from vendor_parts vp where vp.part_id=p.id) best_lead from parts p where ${where} order by p.sku`, params);
  const editor = can(ctx, "purchasing.buy") || can(ctx, "stores.issue");
  return <div className="content">
    <PageHead title="Parts" actions={editor ? <a className="btn primary" href="/purchasing/parts/new">Add part</a> : undefined} />
    <PurchasingTabs ctx={ctx} current="/purchasing/parts" />
    <FilterBar values={sp as any} fields={[{ name: "q", label: "Search SKU, name or category" }]} />
    {rows.length === 0 ? <Empty title="No parts">Add the components and materials you buy and stock.</Empty> :
    <Table head={["SKU", "Name", "Category", "Material", "#On hand", "#Reorder at", "#Avg cost", "#Vendors", "#Fastest lead"]}>
      {rows.map((p) => <tr key={p.id}><td><a className="row-link" href={`/purchasing/parts/${p.id}`}>{p.sku}</a></td><td>{p.name}</td><td>{p.category ?? "—"}</td><td>{p.material ?? "—"}</td>
        <td className="num">{qty(p.on_hand)} {p.uom}</td><td className="num">{qty(p.reorder_level)}</td><td className="num">{inr(p.avg_cost, { decimals: 2 })}</td><td className="num">{p.vendors}</td><td className="num">{p.best_lead != null ? `${p.best_lead} days` : "—"}</td></tr>)}
    </Table>}
  </div>;
}
