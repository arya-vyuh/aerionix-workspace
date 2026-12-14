import { need, needModule, SP } from "@/lib/page";
import { q } from "@/lib/db";
import { can } from "@/lib/ctx";
import { Forbidden, PageHead, Status, Table, Empty } from "@/components/ui";
import { FilterBar } from "@/components/client";
import { PurchasingTabs } from "../tabs";
import { inr } from "@/lib/format";
export const metadata = { title: "Vendors" };
export default async function Page({ searchParams }: { searchParams: SP }) {
  const ctx = await need(); needModule(ctx, "purchasing");
  if (!can(ctx, "purchasing.read")) return <Forbidden what="vendors" />;
  const sp = await searchParams;
  const params: unknown[] = [ctx.company.id]; let where = "v.company_id=$1";
  if (sp.q) { params.push(`%${sp.q}%`); where += ` and (v.name ilike $${params.length} or v.city ilike $${params.length} or array_to_string(v.capabilities,' ') ilike $${params.length})`; }
  if (sp.status) { params.push(sp.status); where += ` and v.status=$${params.length}`; }
  const rows = await q(`select v.*, (select count(*)::int from vendor_parts vp where vp.vendor_id=v.id) parts,
      (select coalesce(sum(total),0) from purchase_orders po where po.vendor_id=v.id and po.status<>'cancelled') po_value from vendors v where ${where} order by v.name`, params);
  return <div className="content">
    <PageHead title="Vendors" actions={can(ctx, "purchasing.buy") ? <a className="btn primary" href="/purchasing/vendors/new">Add vendor</a> : undefined} />
    <PurchasingTabs ctx={ctx} current="/purchasing/vendors" />
    <FilterBar values={sp as any} fields={[{ name: "q", label: "Search name, city or capability" }, { name: "status", label: "Status", options: [{ value: "active", label: "Active" }, { value: "on_hold", label: "On hold" }, { value: "blocked", label: "Blocked" }] }]} />
    {rows.length === 0 ? <Empty title="No vendors">Add suppliers with their capabilities, capacity and terms.</Empty> :
    <Table head={["Vendor", "Location", "Capabilities", "#Capacity / month", "#Parts", "#PO value", "Status"]}>
      {rows.map((v) => <tr key={v.id}><td><a className="row-link" href={`/purchasing/vendors/${v.id}`}>{v.name}</a>{v.is_demo && <span className="badge" style={{ marginLeft: 6 }}>Demo</span>}</td><td>{[v.city, v.state].filter(Boolean).join(", ") || "—"}</td>
        <td>{v.capabilities.join(", ") || "—"}</td><td className="num">{v.monthly_capacity?.toLocaleString("en-IN") ?? "—"}</td><td className="num">{v.parts}</td><td className="num">{inr(v.po_value)}</td><td><Status s={v.status} /></td></tr>)}
    </Table>}
  </div>;
}
