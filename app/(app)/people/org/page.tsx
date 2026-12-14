import { need, needModule } from "@/lib/page";
import { q } from "@/lib/db";
import { can, employeeScopeSql } from "@/lib/ctx";
import { Forbidden, PageHead } from "@/components/ui";
import { PeopleTabs } from "../tabs";
import { initials } from "@/lib/format";
export const metadata = { title: "Org chart" };
type E = { id: string; name: string; title: string; manager_id: string | null; dept: string | null };
export default async function Page() {
  const ctx = await need(); needModule(ctx, "people");
  if (!can(ctx, "employees.read")) return <Forbidden what="the org chart" />;
  const params: unknown[] = [ctx.company.id];
  const rows: E[] = await q(`select e.id, e.name, e.title, e.manager_id, d.name dept from employees e left join departments d on d.id=e.department_id where e.company_id=$1 and e.employment_status<>'exited' and ${employeeScopeSql(ctx, "employees.read", "e", params)} order by e.name`, params);
  const ids = new Set(rows.map((r) => r.id));
  const roots = rows.filter((r) => !r.manager_id || !ids.has(r.manager_id));
  const kids = (id: string) => rows.filter((r) => r.manager_id === id);
  const Node = ({ e }: { e: E }) => <li><span className="node"><span className="avatar" aria-hidden="true">{initials(e.name)}</span><span><a href={`/people/${e.id}`}>{e.name}</a><br /><span className="subtle">{e.title}{e.dept ? ` · ${e.dept}` : ""}</span></span></span>
    {kids(e.id).length > 0 && <ul>{kids(e.id).map((k) => <Node key={k.id} e={k} />)}</ul>}</li>;
  return <div className="content">
    <PageHead title="Organisation chart" meta="Reporting lines. Each nested level reports to the person above it." />
    <PeopleTabs ctx={ctx} current="/people/org" />
    <div className="org card"><ul>{roots.map((r) => <Node key={r.id} e={r} />)}</ul></div>
  </div>;
}
