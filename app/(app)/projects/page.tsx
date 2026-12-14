import { need, needModule, pinned, qsOf, SP } from "@/lib/page";
import { q } from "@/lib/db";
import { can, projectScopeSql } from "@/lib/ctx";
import { PageHead, Status, Table, Empty, Tabs } from "@/components/ui";
import { FilterBar, PinButton, SavedFilters } from "@/components/client";
import { Timeline } from "@/components/timeline";
import { date, inrShort, label } from "@/lib/format";
export const metadata = { title: "Projects" };
const STATUSES = ["planned", "active", "blocked", "on_hold", "completed", "cancelled"];
export default async function Page({ searchParams }: { searchParams: SP }) {
  const ctx = await need(); needModule(ctx, "projects");
  const sp = await searchParams;
  const view = sp.view ?? "list";
  const params: unknown[] = [ctx.company.id];
  let where = `p.company_id=$1 and ${projectScopeSql(ctx, "p", params)}`;
  if (sp.status) { params.push(sp.status); where += ` and p.status=$${params.length}`; }
  if (sp.health) { params.push(sp.health); where += ` and p.health=$${params.length}`; }
  if (sp.q) { params.push(`%${sp.q}%`); where += ` and (p.name ilike $${params.length} or p.code ilike $${params.length})`; }
  const rows = await q(`select p.*, u.name owner_name, d.name dept,
      (select count(*) from tasks t where t.project_id=p.id and t.status<>'done') open_tasks,
      (select count(*) from tasks t where t.project_id=p.id and t.status<>'done' and t.due_date < current_date) overdue,
      (select count(*) from tasks t where t.project_id=p.id and t.status='blocked') blocked
      from projects p left join users u on u.id=p.owner_id left join departments d on d.id=p.department_id where ${where} order by p.status='completed', p.due_date nulls last limit 300`, params);
  const filters = await q(`select id, name, query from saved_filters where user_id=$1 and resource='projects'`, [ctx.user.id]);
  const qs = (v: string) => `/projects?${new URLSearchParams({ ...Object.fromEntries(Object.entries(sp).filter(([, x]) => x)) as any, view: v })}`;
  return <div className="content">
    <PageHead title="Projects" actions={<>{can(ctx, "projects.manage") && <a className="btn primary" href="/projects/new">New project</a>}<PinButton path="/projects" label="Projects" pinned={await pinned(ctx, "/projects")} /></>} />
    <Tabs current={qs(view)} items={[{ href: qs("list"), label: "List" }, { href: qs("board"), label: "Board" }, { href: qs("timeline"), label: "Timeline" }]} />
    <FilterBar values={sp as any} fields={[{ name: "q", label: "Search projects" }, { name: "status", label: "Status", options: STATUSES.map((s) => ({ value: s, label: label(s) })) }, { name: "health", label: "Health", options: ["on_track", "at_risk", "off_track"].map((s) => ({ value: s, label: label(s) })) }]} />
    <SavedFilters resource="projects" filters={filters} current={qsOf(Object.fromEntries(Object.entries(sp).filter(([k]) => k !== "view")))} />
    {rows.length === 0 ? <Empty title="No projects to show">Projects you own, belong to, or manage appear here.</Empty> :
    view === "board" ? <div className="board">{["planned", "active", "blocked", "on_hold", "completed"].map((s) => { const col = rows.filter((r) => r.status === s); return <section key={s} className="col" aria-label={`${label(s)}: ${col.length}`}>
        <div className="col-head"><span>{label(s)}</span><span>{col.length}</span></div>
        {col.map((r) => <article key={r.id} className="tcard"><a className="title" href={`/projects/${r.id}`}>{r.code} {r.name}</a><div className="btn-row"><Status s={r.health} /><span className="subtle">{r.owner_name} · due {date(r.due_date)}</span></div></article>)}
      </section>; })}</div> :
    view === "timeline" ? <Timeline from={rows.reduce((m, r) => (r.start_date && r.start_date < m ? r.start_date : m), "2099-01-01")} to={rows.reduce((m, r) => (r.due_date && r.due_date > m ? r.due_date : m), "2000-01-01")}
        rows={rows.map((r) => ({ id: r.id, label: `${r.code} ${r.name}`, href: `/projects/${r.id}`, start: r.start_date, end: r.due_date }))} /> :
    <Table head={["Project", "Owner", "Status", "Health", "#Open tasks", "#Overdue", "Due", "#Budget"]} caption="Projects">
      {rows.map((r) => <tr key={r.id}><td><a className="row-link" href={`/projects/${r.id}`}>{r.code}</a><div className="subtle">{r.name}</div></td><td>{r.owner_name}</td><td><Status s={r.status} /></td><td><Status s={r.health} /></td>
        <td className="num">{r.open_tasks}</td><td className="num">{Number(r.overdue) > 0 ? <span className="badge bad">{r.overdue}</span> : 0}</td><td>{date(r.due_date)}</td><td className="num">{inrShort(r.budget)}</td></tr>)}
    </Table>}
  </div>;
}
