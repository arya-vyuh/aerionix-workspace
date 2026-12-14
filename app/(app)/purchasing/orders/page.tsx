import { need, needModule, SP } from "@/lib/page";
import { q } from "@/lib/db";
import { can } from "@/lib/ctx";
import { Forbidden, PageHead, Status, Table, Empty } from "@/components/ui";
import { FilterBar } from "@/components/client";
import { PurchasingTabs } from "../tabs";
import { poScopeSql } from "@/lib/services/purchasing";
import { date, inr, label, qty } from "@/lib/format";
export const metadata = { title: "Purchase orders" };
export default async function Page({ searchParams }: { searchParams: SP }) {
  const ctx = await need(); needModule(ctx, "purchasing");
  if (!can(ctx, "purchasing.read")) return <Forbidden what="purchase orders" />;
  const sp = await searchParams;
  const params: unknown[] = [ctx.company.id];
  let where = `po.company_id=$1 and ${poScopeSql(ctx, params)}`;
  if (sp.status) { params.push(sp.status); where += ` and po.status=$${params.length}`; }
  if (sp.q) { params.push(`%${sp.q}%`); where += ` and (po.number ilike $${params.length} or v.name ilike $${params.length})`; }
  const rows = await q(`select po.*, v.name vendor, p.code project_code,
      (select coalesce(sum(qty_ordered),0) from po_lines where po_id=po.id and kind='item') ordered, (select coalesce(sum(qty_received),0) from po_lines where po_id=po.id and kind='item') received
      from purchase_orders po join vendors v on v.id=po.vendor_id left join projects p on p.id=po.project_id where ${where} order by po.created_at desc limit 300`, params);
  return <div className="content">
    <PageHead title="Purchase orders" meta={`Issued in the name of ${ctx.company.legal_name}.`} actions={<a className="btn" href="/api/export/purchase-orders">Export CSV</a>} />
    <PurchasingTabs ctx={ctx} current="/purchasing/orders" />
    <FilterBar values={sp as any} fields={[{ name: "q", label: "Search PO or vendor" }, { name: "status", label: "Status", options: ["issued", "partially_received", "received", "closed", "cancelled"].map((s) => ({ value: s, label: label(s) })) }]} />
    {rows.length === 0 ? <Empty title="No purchase orders yet">POs are issued from approved purchase requests.</Empty> :
    <Table head={["PO", "Vendor", "Project", "Issued", "#Received / ordered", "#Total incl. GST", "Status"]}>
      {rows.map((r) => <tr key={r.id}><td><a className="row-link" href={`/purchasing/orders/${r.id}`}>{r.number}</a></td><td>{r.vendor}</td><td>{r.project_code ?? "—"}</td><td>{date(r.issue_date)}</td>
        <td className="num">{qty(r.received)} / {qty(r.ordered)}</td><td className="num">{inr(r.total)}</td><td><Status s={r.status} /></td></tr>)}
    </Table>}
  </div>;
}
