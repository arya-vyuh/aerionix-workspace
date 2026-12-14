import { need, needModule, pinned, qsOf, SP } from "@/lib/page";
import { q } from "@/lib/db";
import { can } from "@/lib/ctx";
import { prScopeSql } from "@/lib/services/purchasing";
import { PageHead, Status, Table, Empty } from "@/components/ui";
import { FilterBar, PinButton, SavedFilters } from "@/components/client";
import { PurchasingTabs } from "./tabs";
import { date, label } from "@/lib/format";
export const metadata = { title: "Purchasing" };
const STATUSES = ["submitted", "sourcing", "pending_approval", "approved", "ordered", "rejected", "closed"];
export default async function Page({ searchParams }: { searchParams: SP }) {
  const ctx = await need(); needModule(ctx, "purchasing");
  const sp = await searchParams;
  const params: unknown[] = [ctx.company.id];
  let where = `pr.company_id=$1 and ${prScopeSql(ctx, params)}`;
  if (sp.status) { params.push(sp.status); where += ` and pr.status=$${params.length}`; }
  if (sp.q) { params.push(`%${sp.q}%`); where += ` and (pr.number ilike $${params.length} or pr.title ilike $${params.length})`; }
  if (sp.mine) { params.push(ctx.user.id); where += ` and pr.requester_id=$${params.length}`; }
  const [rows, filters] = await Promise.all([
    q(`select pr.*, u.name requester, p.code project_code, p.id pid, (select sum(qty) from purchase_request_lines where pr_id=pr.id) qty,
              (select o.number from purchase_orders o where o.pr_id=pr.id and o.status<>'cancelled' limit 1) po_number
       from purchase_requests pr join users u on u.id=pr.requester_id left join projects p on p.id=pr.project_id where ${where} order by pr.created_at desc limit 300`, params),
    q(`select id, name, query from saved_filters where user_id=$1 and resource='purchase_requests' order by name`, [ctx.user.id]),
  ]);
  return <div className="content">
    <PageHead title="Purchasing" meta="Requests, RFQs, approvals, purchase orders and deliveries."
      actions={<>{can(ctx, "purchasing.request") && <a className="btn primary" href="/purchasing/requests/new">New purchase request</a>}<PinButton path="/purchasing" label="Purchasing" pinned={await pinned(ctx, "/purchasing")} /></>} />
    <PurchasingTabs ctx={ctx} current="/purchasing" />
    <FilterBar values={sp as any} fields={[{ name: "q", label: "Search number or title" }, { name: "status", label: "Status", options: STATUSES.map((s) => ({ value: s, label: label(s) })) }, { name: "mine", label: "Raised by", options: [{ value: "1", label: "Me" }] }]} />
    <SavedFilters resource="purchase_requests" filters={filters} current={qsOf(sp)} />
    {rows.length === 0 ? <Empty title="No purchase requests" action={can(ctx, "purchasing.request") ? <a className="btn primary" href="/purchasing/requests/new">Raise the first request</a> : undefined}>Requests you raise or can see will appear here.</Empty> :
    <Table head={["Request", "Project", "Requested by", "#Qty", "Status", "PO", "Raised"]} caption="Purchase requests">
      {rows.map((r) => <tr key={r.id}>
        <td><a className="row-link" href={`/purchasing/requests/${r.id}`}>{r.number}</a><div className="subtle">{r.title}</div></td>
        <td>{r.project_code ? <a href={`/projects/${r.pid}`}>{r.project_code}</a> : "—"}</td><td>{r.requester}</td>
        <td className="num">{Number(r.qty).toLocaleString("en-IN")}</td><td><Status s={r.status} /></td><td className="mono">{r.po_number ?? "—"}</td><td>{date(r.created_at)}</td></tr>)}
    </Table>}
    <p className="subtle" style={{ marginTop: 12 }}><a className="link" href="/api/export/purchase-requests">Export CSV</a> (only rows you can see)</p>
  </div>;
}
