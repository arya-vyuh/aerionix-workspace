import { need, SP, qsOf } from "@/lib/page";
import { q } from "@/lib/db";
import { PageHead, Table, Empty } from "@/components/ui";
import { FilterBar } from "@/components/client";
import { SettingsTabs, requireSetting } from "../tabs";
import { dateTime, label } from "@/lib/format";
export const metadata = { title: "Audit log" };
export default async function Page({ searchParams }: { searchParams: SP }) {
  const ctx = await need(); requireSetting(ctx, "audit.read");
  const sp = await searchParams;
  const params: unknown[] = [ctx.company.id]; let where = "a.company_id=$1";
  if (sp.entity) { params.push(sp.entity); where += ` and a.entity_type=$${params.length}`; }
  if (sp.action) { params.push(`%${sp.action}%`); where += ` and a.action ilike $${params.length}`; }
  if (sp.actor) { params.push(`%${sp.actor}%`); where += ` and u.name ilike $${params.length}`; }
  const page = Math.max(1, Number(sp.page ?? 1));
  const rows = await q(`select a.*, u.name actor from audit_log a left join users u on u.id=a.actor_id where ${where} order by a.at desc limit 101 offset ${(page - 1) * 100}`, params);
  const entities = (await q(`select distinct entity_type from audit_log where company_id=$1 order by 1`, [ctx.company.id])).map((r) => ({ value: r.entity_type, label: label(r.entity_type) }));
  const more = rows.length > 100;
  return <div className="content">
    <PageHead title="Audit log" meta="Append-only record of sign-ins, permission changes, approvals, money and stock movements, downloads and exports." actions={<a className="btn" href="/api/export/audit">Export CSV</a>} />
    <SettingsTabs ctx={ctx} current="/settings/audit" />
    <FilterBar values={sp as any} fields={[{ name: "entity", label: "Record type", options: entities }, { name: "action", label: "Action contains" }, { name: "actor", label: "Person" }]} />
    {rows.length === 0 ? <Empty title="No matching entries" /> :
    <Table head={["When", "Who", "Record", "Action", "Details", "IP"]}>
      {rows.slice(0, 100).map((r) => <tr key={r.id}><td>{dateTime(r.at)}</td><td>{r.actor ?? "System"}</td><td>{label(r.entity_type)}</td><td>{label(r.action)}</td>
        <td style={{ maxWidth: 420 }}><code style={{ fontSize: 12, wordBreak: "break-word" }}>{r.changes ? JSON.stringify(r.changes).slice(0, 300) : "—"}</code></td><td>{r.ip ?? "—"}</td></tr>)}
    </Table>}
    <div className="btn-row" style={{ marginTop: 12 }}>
      {page > 1 && <a className="btn" href={`?${qsOf({ ...sp, page: String(page - 1) })}`}>Newer</a>}
      {more && <a className="btn" href={`?${qsOf({ ...sp, page: String(page + 1) })}`}>Older</a>}
    </div>
  </div>;
}
