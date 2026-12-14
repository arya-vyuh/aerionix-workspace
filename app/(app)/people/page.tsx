import { need, needModule, deptOptions, pinned, SP } from "@/lib/page";
import { q } from "@/lib/db";
import { can, employeeScopeSql } from "@/lib/ctx";
import { Forbidden, PageHead, Status, Table, Empty } from "@/components/ui";
import { FilterBar, PinButton } from "@/components/client";
import { PeopleTabs } from "./tabs";
import { initials, label } from "@/lib/format";
export const metadata = { title: "People" };
export default async function Page({ searchParams }: { searchParams: SP }) {
  const ctx = await need(); needModule(ctx, "people");
  if (!can(ctx, "employees.read")) return <Forbidden what="the directory" />;
  const sp = await searchParams;
  const params: unknown[] = [ctx.company.id];
  let where = `e.company_id=$1 and ${employeeScopeSql(ctx, "employees.read", "e", params)}`;
  if (sp.q) { params.push(`%${sp.q}%`); where += ` and (e.name ilike $${params.length} or e.title ilike $${params.length} or array_to_string(e.skills,' ') ilike $${params.length})`; }
  if (sp.department) { params.push(sp.department); where += ` and e.department_id=$${params.length}`; }
  if (sp.status) { params.push(sp.status); where += ` and e.employment_status=$${params.length}`; }
  const rows = await q(`select e.id, e.name, e.title, e.work_email, e.phone, e.employment_status, e.skills, d.name dept, m.name manager from employees e left join departments d on d.id=e.department_id left join employees m on m.id=e.manager_id where ${where} order by e.name`, params);
  return <div className="content">
    <PageHead title="People" actions={<>{can(ctx, "employees.manage") && <a className="btn primary" href="/people/new">Add employee</a>}<PinButton path="/people" label="People" pinned={await pinned(ctx, "/people")} /></>} />
    <PeopleTabs ctx={ctx} current="/people" />
    <FilterBar values={sp as any} fields={[{ name: "q", label: "Search name, title or skill" }, { name: "department", label: "Department", options: await deptOptions(ctx) }, { name: "status", label: "Status", options: ["onboarding", "active", "on_leave", "notice", "exited"].map((s) => ({ value: s, label: label(s) })) }]} />
    {rows.length === 0 ? <Empty title="No one matches" /> :
    <Table head={["Name", "Title", "Department", "Reports to", "Skills", "Status"]} caption="Employee directory">
      {rows.map((e) => <tr key={e.id}><td><span className="btn-row" style={{ flexWrap: "nowrap" }}><span className="avatar" aria-hidden="true">{initials(e.name)}</span><span><a className="row-link" href={`/people/${e.id}`}>{e.name}</a><div className="subtle">{e.work_email}</div></span></span></td>
        <td>{e.title}</td><td>{e.dept ?? "—"}</td><td>{e.manager ?? "—"}</td><td className="subtle">{(e.skills ?? []).slice(0, 3).join(", ")}</td><td><Status s={e.employment_status} /></td></tr>)}
    </Table>}
    <p className="subtle" style={{ marginTop: 12 }}><a className="link" href="/api/export/employees">Export CSV</a> (respects your access)</p>
  </div>;
}
