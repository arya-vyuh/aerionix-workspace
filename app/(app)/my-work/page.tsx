import { need, usersOptions, SP } from "@/lib/page";
import { q } from "@/lib/db";
import { projectScopeSql } from "@/lib/ctx";
import { myWorkSummary } from "@/lib/services/dashboard";
import { PageHead, Card, Status, Tabs, Empty, Table } from "@/components/ui";
import { CheckIn, Form, TaskBoard, StatusMenu, PriorityBadge } from "@/components/client";
import { date, label, time } from "@/lib/format";
export const metadata = { title: "My Work" };
const COLS = [{ value: "todo", label: "To do" }, { value: "in_progress", label: "In progress" }, { value: "blocked", label: "Blocked" }, { value: "done", label: "Done" }];

/** What do I need to do today? What is waiting on someone else? */
export default async function Page({ searchParams }: { searchParams: SP }) {
  const ctx = await need();
  const sp = await searchParams;
  const me = await myWorkSummary(ctx);
  const filter = sp.filter ?? "all";
  const view = sp.view ?? "list";
  const list = filter === "today" ? me.today : filter === "overdue" ? me.overdue : filter === "blocked" ? me.blocked : me.tasks;
  const pp: unknown[] = [ctx.company.id];
  const projects = ctx.modules.has("projects") ? await q(`select p.id, p.code, p.name from projects p where p.company_id=$1 and p.status not in ('completed','cancelled') and ${projectScopeSql(ctx, "p", pp)} order by p.code`, pp) : [];
  const leave = ctx.modules.has("hr") && ctx.employee ? await q(`select l.id, l.start_date, l.end_date, l.days, l.status, t.name from leave_requests l join leave_types t on t.id=l.leave_type_id where l.employee_id=$1 order by l.start_date desc limit 4`, [ctx.employee.id]) : [];
  const link = (f: string, v = view) => `/my-work?filter=${f}&view=${v}`;
  return <div className="content">
    <PageHead title="My Work" meta="Your tasks, attendance and requests. The same tasks appear on each project's board."
      actions={ctx.modules.has("projects") ? <a className="btn primary" href="#new-task">New task</a> : undefined} />
    <div className="split">
      <div className="stack">
        {ctx.modules.has("projects") ? <>
          <Tabs current={link(filter)} items={[{ href: link("all"), label: "All open", count: me.tasks.length }, { href: link("today"), label: "Today", count: me.today.length }, { href: link("overdue"), label: "Overdue", count: me.overdue.length }, { href: link("blocked"), label: "Blocked", count: me.blocked.length }]} />
          <div className="btn-row" style={{ marginBottom: 8 }}><a className="chip" aria-current={view === "list" ? "true" : undefined} href={link(filter, "list")}>List</a><a className="chip" aria-current={view === "board" ? "true" : undefined} href={link(filter, "board")}>Board</a></div>
          {list.length === 0 ? <Empty title={filter === "overdue" ? "Nothing overdue" : "No open tasks here"}>Tasks assigned to you appear here as soon as they're created.</Empty> :
            view === "board" ? <TaskBoard columns={COLS} tasks={list.map((t) => ({ id: t.id, title: t.title, status: t.status, priority: t.priority, due_date: t.due_date, blocker: t.blocker, project_code: t.project_code, overdue: t.overdue, assignee_name: ctx.user.name }))} /> :
            <Table head={["Task", "Project", "Due", "Priority", "Status"]} caption="My tasks">
              {list.map((t) => <tr key={t.id}><td><a className="row-link" href={`/tasks/${t.id}`}>{t.title}</a>{t.blocker && t.status === "blocked" && <div className="subtle">Blocked: {t.blocker}</div>}</td>
                <td>{t.project_code ?? "Personal"}</td><td>{date(t.due_date)}{t.overdue && <> <Status s="overdue" /></>}</td><td><PriorityBadge p={t.priority} /></td><td><StatusMenu taskId={t.id} status={t.status} options={COLS} /></td></tr>)}
            </Table>}
          <Card title="New task" id="new-task"><Form action="/api/tasks" submitLabel="Add task" resetOnSuccess initial={{ priority: "medium" }}
            fields={[{ name: "title", label: "Task", required: true }, [{ name: "project_id", label: "Project", type: "select", options: projects.map((p) => ({ value: p.id, label: `${p.code} ${p.name}` })), help: "Leave empty for a personal task" },
              { name: "assignee_id", label: "Assign to", type: "select", options: await usersOptions(ctx), help: "Defaults to you" }, { name: "priority", label: "Priority", type: "select", required: true, options: ["low", "medium", "high", "urgent"].map((x) => ({ value: x, label: label(x) })) },
              { name: "due_date", label: "Due", type: "date" }, { name: "recurrence", label: "Repeats", type: "select", options: ["daily", "weekly", "monthly"].map((x) => ({ value: x, label: label(x) })) }]]} /></Card>
        </> : <div className="alert info">The Projects & Tasks module is turned off for this company.</div>}
      </div>
      <div className="stack">
        {me.att && <Card title="Attendance" id="attendance">{me.att.open ? <p>Checked in at <strong>{time(me.att.since)}</strong>{me.att.onBreak ? " · on a break" : ""}</p> : <p className="muted">You're not checked in.</p>}
          <CheckIn state={{ open: me.att.open, onBreak: me.att.onBreak, since: me.att.since }} locationMode={ctx.company.attendance_location_mode} />
          <p className="subtle" style={{ marginTop: 8 }}><a className="link" href="/people/attendance">Timesheet, overtime and corrections</a></p></Card>}
        <Card title="Waiting on others">
          {me.pendingReqs.length === 0 && me.waiting.length === 0 ? <p className="muted">Nothing is waiting on anyone else.</p> : <ul className="feed">
            {me.pendingReqs.map((r) => <li key={r.id}><a href={`/approvals/${r.id}`}>{r.title}</a><br /><span className="subtle">{label(r.kind)} approval · waiting on <strong>{r.waiting_on}</strong></span></li>)}
            {me.waiting.map((t) => <li key={t.id}><a href={`/tasks/${t.id}`}>{t.title}</a><br /><span className="subtle">Assigned to {t.assignee_name} · <Status s={t.status} /> · due {date(t.due_date)}</span></li>)}</ul>}
        </Card>
        {leave.length > 0 && <Card title="My leave" actions={<a className="btn sm" href="/people/leave/new">Request leave</a>}><ul className="feed">{leave.map((l) => <li key={l.id}><a href={`/people/leave/${l.id}`}>{l.name}</a> · {date(l.start_date)}–{date(l.end_date)} ({l.days}d) <Status s={l.status} /></li>)}</ul></Card>}
        {me.interviews.length > 0 && <Card title="Upcoming interviews"><ul className="feed">{me.interviews.map((i) => <li key={i.id}><a href={`/people/hiring/${i.cid}`}>{i.candidate}</a> · {date(i.scheduled_at)} {time(i.scheduled_at)}</li>)}</ul></Card>}
      </div>
    </div>
  </div>;
}
