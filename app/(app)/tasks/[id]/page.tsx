import { notFound } from "next/navigation";
import { need, needModule, usersOptions } from "@/lib/page";
import { q, one } from "@/lib/db";
import { canEditTask, canViewTask } from "@/lib/services/work";
import { PageHead, Card, Status } from "@/components/ui";
import { Form, StatusMenu, PriorityBadge } from "@/components/client";
import { date, dateTime, label } from "@/lib/format";

const COLS = [{ value: "todo", label: "To do" }, { value: "in_progress", label: "In progress" }, { value: "blocked", label: "Blocked" }, { value: "done", label: "Done" }];
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await need(); needModule(ctx, "projects");
  const { id } = await params;
  const t = await one(`select t.*, u.name assignee_name, c.name creator_name, p.code project_code, p.name project_name, m.name milestone_name, par.title parent_title
                       from tasks t left join users u on u.id=t.assignee_id left join users c on c.id=t.creator_id left join projects p on p.id=t.project_id
                       left join milestones m on m.id=t.milestone_id left join tasks par on par.id=t.parent_id where t.id=$1 and t.company_id=$2`, [id, ctx.company.id]).catch(() => null);
  if (!t || !(await canViewTask(ctx, t))) notFound();
  const edit = await canEditTask(ctx, t);
  const [subs, comments, users] = await Promise.all([
    q(`select t.*, u.name assignee_name from tasks t left join users u on u.id=t.assignee_id where parent_id=$1 order by created_at`, [id]),
    q(`select c.*, u.name author from task_comments c join users u on u.id=c.author_id where task_id=$1 order by created_at`, [id]),
    usersOptions(ctx),
  ]);
  const ms = t.project_id ? await q(`select id, name from milestones where project_id=$1`, [t.project_id]) : [];
  return <div className="content">
    <PageHead title={t.title} crumbs={t.project_id ? [{ href: `/projects/${t.project_id}?tab=tasks`, label: `${t.project_code} tasks` }] : [{ href: "/my-work", label: "My Work" }]}
      meta={<span className="btn-row">{edit ? <StatusMenu taskId={id} status={t.status} options={COLS} /> : <Status s={t.status} />}<PriorityBadge p={t.priority} /><span>Assigned to {t.assignee_name ?? "nobody"} · due {date(t.due_date)}{t.recurrence ? ` · repeats ${t.recurrence}` : ""}</span></span>} />
    <div className="split"><div className="stack">
      {t.status === "blocked" && t.blocker && <div className="alert bad" role="status"><strong>Blocked:</strong> {t.blocker}</div>}
      {t.description && <Card title="Description"><p style={{ whiteSpace: "pre-wrap" }}>{t.description}</p></Card>}
      <Card title={`Subtasks (${subs.length})`}>
        {subs.length > 0 && <ul className="feed">{subs.map((s) => <li key={s.id} className="btn-row" style={{ justifyContent: "space-between" }}><a href={`/tasks/${s.id}`}>{s.title}</a><span className="btn-row"><span className="subtle">{s.assignee_name}</span><StatusMenu taskId={s.id} status={s.status} options={COLS} /></span></li>)}</ul>}
        {edit && <Form action="/api/tasks" extra={{ parent_id: id }} submitLabel="Add subtask" resetOnSuccess fields={[[{ name: "title", label: "Subtask", required: true }, { name: "assignee_id", label: "Assignee", type: "select", options: users }, { name: "due_date", label: "Due", type: "date" }]]} />}
      </Card>
      <Card title={`Comments (${comments.length})`}>
        <ul className="feed">{comments.map((c) => <li key={c.id}><strong>{c.author}</strong> <span className="subtle">{dateTime(c.created_at)}</span><p style={{ margin: "4px 0 0", whiteSpace: "pre-wrap" }}>{c.body}</p></li>)}</ul>
        <Form action={`/api/tasks/${id}/comments`} submitLabel="Comment" resetOnSuccess fields={[{ name: "body", label: "Add a comment (use @Name to mention someone)", type: "textarea", required: true }]} />
      </Card>
      {ctx.modules.has("documents") && <Card title="Attachments"><p className="subtle">Attach files from <a className="link" href={`/documents?upload=1&entity_type=task&entity_id=${id}${t.project_id ? `&project=${t.project_id}` : ""}`}>Documents</a>. They inherit the folder's access rules.</p>
        {(await q(`select id, title from documents where entity_type='task' and entity_id=$1`, [id])).map((d) => <div key={d.id}><a className="link" href={`/documents/${d.id}`}>{d.title}</a></div>)}</Card>}
    </div><div className="stack">
      {edit && <Card title="Edit"><Form action={`/api/tasks/${id}`} method="PATCH" submitLabel="Save changes"
        initial={{ title: t.title, assignee_id: t.assignee_id ?? "", priority: t.priority, due_date: t.due_date ?? "", blocker: t.blocker ?? "", milestone_id: t.milestone_id ?? "", description: t.description ?? "" }}
        fields={[{ name: "title", label: "Title", required: true }, { name: "assignee_id", label: "Assignee", type: "select", options: users }, { name: "priority", label: "Priority", type: "select", required: true, options: ["low", "medium", "high", "urgent"].map((x) => ({ value: x, label: label(x) })) },
          { name: "due_date", label: "Due", type: "date" }, ...(ms.length ? [{ name: "milestone_id", label: "Milestone", type: "select" as const, options: ms.map((m) => ({ value: m.id, label: m.name })) }] : []),
          { name: "blocker", label: "Blocker (what's stopping this?)" }, { name: "description", label: "Description", type: "textarea" }]} /></Card>}
      <Card title="Details"><dl className="props"><dt>Project</dt><dd>{t.project_id ? <a className="link" href={`/projects/${t.project_id}`}>{t.project_code} {t.project_name}</a> : "Personal"}</dd>
        <dt>Milestone</dt><dd>{t.milestone_name ?? "—"}</dd>{t.parent_id && <><dt>Parent</dt><dd><a className="link" href={`/tasks/${t.parent_id}`}>{t.parent_title}</a></dd></>}
        <dt>Created by</dt><dd>{t.creator_name} · {date(t.created_at)}</dd><dt>Completed</dt><dd>{t.completed_at ? dateTime(t.completed_at) : "—"}</dd></dl></Card>
    </div></div>
  </div>;
}
