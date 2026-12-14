import { need, needModule, SP } from "@/lib/page";
import { q } from "@/lib/db";
import { projectScopeSql } from "@/lib/ctx";
import { PageHead, Status, Table, Empty } from "@/components/ui";
import { FilterBar, StatusMenu, PriorityBadge } from "@/components/client";
import { date, label } from "@/lib/format";
export const metadata = { title: "Tasks" };
const COLS = [{ value: "todo", label: "To do" }, { value: "in_progress", label: "In progress" }, { value: "blocked", label: "Blocked" }, { value: "done", label: "Done" }];
/** Task list across my team and visible projects (opened from dashboard KPIs). */
export default async function Page({ searchParams }: { searchParams: SP }) {
  const ctx = await need(); needModule(ctx, "projects");
  const sp = await searchParams;
  const params: unknown[] = [ctx.company.id, ctx.user.id, ctx.teamUserIds];
  const ps = projectScopeSql(ctx, "p", params);
  let where = `t.company_id=$1 and (t.assignee_id=$2 or t.creator_id=$2 or t.assignee_id = any($3::uuid[]) or (p.id is not null and ${ps}))`;
  if (sp.scope === "team") where += ` and (t.assignee_id = any($3::uuid[]) or p.owner_id=$2)`;
  if (sp.overdue) where += ` and t.due_date < current_date and t.status<>'done'`;
  if (sp.status) { params.push(sp.status); where += ` and t.status=$${params.length}`; } else if (!sp.all) where += ` and t.status<>'done'`;
  if (sp.q) { params.push(`%${sp.q}%`); where += ` and t.title ilike $${params.length}`; }
  const rows = await q(`select t.*, u.name assignee_name, p.code project_code, (t.due_date < current_date and t.status<>'done') overdue from tasks t left join users u on u.id=t.assignee_id left join projects p on p.id=t.project_id where ${where} order by t.due_date nulls last limit 300`, params);
  return <div className="content">
    <PageHead title={sp.scope === "team" ? "Team tasks" : "Tasks"} meta={sp.overdue ? "Overdue only" : undefined} />
    <FilterBar values={sp as any} fields={[{ name: "q", label: "Search tasks" }, { name: "scope", label: "Scope", options: [{ value: "team", label: "My team" }] }, { name: "status", label: "Status", options: COLS }, { name: "overdue", label: "Due", options: [{ value: "1", label: "Overdue" }] }]} />
    {rows.length === 0 ? <Empty title="No tasks match" /> :
      <Table head={["Task", "Assignee", "Project", "Due", "Priority", "Status"]}>{rows.map((t) => <tr key={t.id}><td><a className="row-link" href={`/tasks/${t.id}`}>{t.title}</a>{t.status === "blocked" && t.blocker && <div className="subtle">Blocked: {t.blocker}</div>}</td><td>{t.assignee_name}</td><td>{t.project_code ?? "Personal"}</td>
        <td>{date(t.due_date)}{t.overdue && <> <Status s="overdue" /></>}</td><td><PriorityBadge p={t.priority} /></td><td><StatusMenu taskId={t.id} status={t.status} options={COLS} /></td></tr>)}</Table>}
    <p className="subtle">{label("showing")} {rows.length} task(s).</p>
  </div>;
}
