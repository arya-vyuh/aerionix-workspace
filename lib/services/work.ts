import { PoolClient } from "pg";
import { ApiError, can, canManageProject, canSeeProject, Ctx, scopeOf } from "../ctx";
import { nextNumber, one, q } from "../db";
import { activity, audit, notify } from "../api";
import { ensureFolder } from "../company";
import { checkRefs } from "./crud";

export async function loadProject(ctx: Ctx, id: string, c?: PoolClient) {
  const p = await one(`select * from projects where id=$1 and company_id=$2`, [id, ctx.company.id], c);
  if (!p || !canSeeProject(ctx, p)) throw new ApiError(404, "Project not found or you don't have access.");
  return p;
}

export async function createProject(c: PoolClient, ctx: Ctx, b: { name: string; code?: string | null; description?: string | null; owner_id?: string | null; department_id?: string | null; start_date?: string | null; due_date?: string | null; budget?: number | null; crm_company_id?: string | null; contact_id?: string | null; opportunity_id?: string | null; member_ids?: string[] }) {
  const s = scopeOf(ctx, "projects.manage");
  if (!s.all && !(b.department_id && s.departments.includes(b.department_id))) throw new ApiError(403, "You can create projects only in departments you manage.");
  await checkRefs(ctx, { department_id: b.department_id, crm_company_id: b.crm_company_id, contact_id: b.contact_id, opportunity_id: b.opportunity_id });
  const code = b.code || (await nextNumber(c, ctx.company.id, "project", "PRJ"));
  const owner = b.owner_id ?? ctx.user.id;
  const ou = await one(`select id from users where id=$1 and company_id=$2`, [owner, ctx.company.id], c);
  if (!ou) throw new ApiError(422, "Owner must be a user in this company.", { owner_id: "Unknown user" });
  const p = await one(`insert into projects(company_id, code, name, description, owner_id, department_id, start_date, due_date, budget, crm_company_id, contact_id, opportunity_id, status)
                       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'active') returning *`,
    [ctx.company.id, code, b.name, b.description ?? null, owner, b.department_id ?? null, b.start_date ?? null, b.due_date ?? null, b.budget ?? 0, b.crm_company_id ?? null, b.contact_id ?? null, b.opportunity_id ?? null], c);
  const members = new Set([owner, ctx.user.id, ...(b.member_ids ?? [])]);
  for (const m of members) await q(`insert into project_members(project_id, user_id, role) select $1, id, $3 from users where id=$2 and company_id=$4 on conflict do nothing`, [p.id, m, m === owner ? "owner" : "member", ctx.company.id], c);
  await ensureFolder(c, ctx.company.id, "project", p.id, `${code} ${b.name}`);
  await activity(c, ctx, p.id, "project", p.id, `${ctx.user.name} created the project`);
  if (owner !== ctx.user.id) await notify(c, ctx.company.id, [owner], { kind: "assignment", title: `You own project ${code}: ${b.name}`, link: `/projects/${p.id}` });
  await audit(c, ctx, "project", p.id, "create", { code, name: b.name });
  return p;
}

/** Turn a won opportunity into a project, keeping customer, contact and opportunity links. Idempotent per opportunity. */
export async function opportunityToProject(c: PoolClient, ctx: Ctx, oppId: string, b: { name?: string | null; owner_id?: string | null; department_id?: string | null; budget?: number | null; due_date?: string | null }) {
  if (!can(ctx, "crm.write")) throw new ApiError(403, "Only sales can convert opportunities.");
  const o = await one(`select o.*, cc.name company_name from opportunities o left join crm_companies cc on cc.id=o.crm_company_id where o.id=$1 and o.company_id=$2 for update of o`, [oppId, ctx.company.id], c);
  if (!o) throw new ApiError(404, "Opportunity not found.");
  if (o.project_id) return { id: o.project_id, replayed: true };
  if (o.stage !== "won") throw new ApiError(409, "Mark the opportunity as won first.");
  const p = await createProject(c, { ...ctx, grants: new Map([...ctx.grants, ["projects.manage", [{ scope: "company", id: null, roleKey: "sales" }]]]) }, {
    name: b.name ?? `${o.company_name ? o.company_name + ": " : ""}${o.name}`, owner_id: b.owner_id ?? o.owner_id, department_id: b.department_id ?? null,
    budget: b.budget ?? null, due_date: b.due_date ?? null, crm_company_id: o.crm_company_id, contact_id: o.contact_id, opportunity_id: o.id,
    description: `Created from won opportunity "${o.name}" (value ₹${Number(o.amount).toLocaleString("en-IN")}).`,
  });
  await q(`update opportunities set project_id=$2 where id=$1`, [o.id, p.id], c);
  await q(`insert into crm_activities(company_id, crm_company_id, contact_id, opportunity_id, kind, summary, author_id) values ($1,$2,$3,$4,'note',$5,$6)`,
    [ctx.company.id, o.crm_company_id, o.contact_id, o.id, `Converted to project ${p.code}`, ctx.user.id], c);
  await audit(c, ctx, "opportunity", o.id, "convert_to_project", { project_id: p.id });
  return { id: p.id, code: p.code };
}

export async function setOpportunityStage(c: PoolClient, ctx: Ctx, id: string, stage: string, lost_reason?: string | null) {
  if (!can(ctx, "crm.write")) throw new ApiError(403, "You can't edit opportunities.");
  if (stage === "lost" && !lost_reason) throw new ApiError(422, "Give a reason for losing the deal.", { lost_reason: "Required" });
  const o = await one(`update opportunities set stage=$3, lost_reason=$4, won_at = case when $3='won' then coalesce(won_at, now()) else null end,
                       probability = case $3 when 'won' then 100 when 'lost' then 0 else probability end where id=$1 and company_id=$2 returning *`, [id, ctx.company.id, stage, lost_reason ?? null], c);
  if (!o) throw new ApiError(404, "Opportunity not found.");
  await q(`insert into crm_activities(company_id, crm_company_id, contact_id, opportunity_id, kind, summary, author_id) values ($1,$2,$3,$4,'note',$5,$6)`,
    [ctx.company.id, o.crm_company_id, o.contact_id, o.id, `Stage changed to ${stage}${lost_reason ? `: ${lost_reason}` : ""}`, ctx.user.id], c);
  await audit(c, ctx, "opportunity", id, "stage", { stage });
  return o;
}

// ---------- Tasks ----------
export async function canEditTask(ctx: Ctx, t: any, c?: PoolClient) {
  if (t.assignee_id === ctx.user.id || t.creator_id === ctx.user.id) return true;
  if (t.project_id) {
    const p = await one(`select id, owner_id, department_id from projects where id=$1`, [t.project_id], c);
    if (p && canManageProject(ctx, p)) return true;
    if (ctx.projectIds.includes(t.project_id) && can(ctx, "tasks.manage")) return true;
  }
  return false;
}
export async function canViewTask(ctx: Ctx, t: any) {
  if (await canEditTask(ctx, t)) return true;
  if (t.project_id) { const p = await one(`select id, owner_id, department_id from projects where id=$1`, [t.project_id]); return !!p && canSeeProject(ctx, p); }
  return false;
}

export async function createTask(c: PoolClient, ctx: Ctx, b: { title: string; description?: string | null; project_id?: string | null; milestone_id?: string | null; parent_id?: string | null; assignee_id?: string | null; priority?: string; due_date?: string | null; recurrence?: string | null; status?: string }) {
  let projectId = b.project_id ?? null;
  if (b.parent_id) {
    const parent = await one(`select * from tasks where id=$1 and company_id=$2`, [b.parent_id, ctx.company.id], c);
    if (!parent || !(await canEditTask(ctx, parent, c))) throw new ApiError(404, "Parent task not found.");
    projectId = parent.project_id;
  }
  const assignee = b.assignee_id ?? ctx.user.id;
  if (projectId) {
    const p = await one(`select * from projects where id=$1 and company_id=$2`, [projectId, ctx.company.id], c);
    if (!p) throw new ApiError(422, "Unknown project");
    const member = ctx.projectIds.includes(p.id);
    if (!canManageProject(ctx, p) && !(member && can(ctx, "tasks.manage"))) throw new ApiError(403, "You can't add tasks to this project.");
    if (assignee !== ctx.user.id) {
      const am = await one(`select 1 from project_members where project_id=$1 and user_id=$2`, [p.id, assignee], c);
      if (!am) await q(`insert into project_members(project_id, user_id) select $1, id from users where id=$2 and company_id=$3 on conflict do nothing`, [p.id, assignee, ctx.company.id], c);
    }
  } else if (assignee !== ctx.user.id) {
    // assigning a personal/team task to someone else: must be in my team, or I manage tasks company-wide
    const s = scopeOf(ctx, "tasks.manage");
    if (!s.all && !ctx.teamUserIds.includes(assignee)) throw new ApiError(403, "You can assign tasks only to people in your team or on your projects.");
  }
  if (b.milestone_id) { const m = await one(`select 1 from milestones where id=$1 and project_id=$2`, [b.milestone_id, projectId], c); if (!m) throw new ApiError(422, "Milestone isn't on this project."); }
  const au = await one(`select id from users where id=$1 and company_id=$2`, [assignee, ctx.company.id], c);
  if (!au) throw new ApiError(422, "Unknown assignee", { assignee_id: "Unknown user" });
  const t = await one(`insert into tasks(company_id, project_id, milestone_id, parent_id, title, description, status, priority, assignee_id, creator_id, due_date, recurrence, position)
                       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12, extract(epoch from now())) returning *`,
    [ctx.company.id, projectId, b.milestone_id ?? null, b.parent_id ?? null, b.title, b.description ?? null, b.status ?? "todo", b.priority ?? "medium", assignee, ctx.user.id, b.due_date ?? null, b.recurrence ?? null], c);
  if (assignee !== ctx.user.id) await notify(c, ctx.company.id, [assignee], { kind: "assignment", title: `New task: ${b.title}`, body: `Assigned by ${ctx.user.name}`, link: `/tasks/${t.id}` });
  if (projectId) await activity(c, ctx, projectId, "task", t.id, `${ctx.user.name} added task "${b.title}"`, `/tasks/${t.id}`);
  await audit(c, ctx, "task", t.id, "create", { title: b.title, assignee });
  return t;
}

export async function updateTask(c: PoolClient, ctx: Ctx, id: string, b: Record<string, any>) {
  const t = await one(`select * from tasks where id=$1 and company_id=$2 for update`, [id, ctx.company.id], c);
  if (!t || !(await canViewTask(ctx, t))) throw new ApiError(404, "Task not found.");
  if (!(await canEditTask(ctx, t, c))) throw new ApiError(403, "You can't change this task.");
  const allowed = ["title", "description", "status", "priority", "assignee_id", "due_date", "blocker", "milestone_id", "recurrence", "position"];
  const keys = allowed.filter((k) => b[k] !== undefined);
  if (b.status === "blocked" && !(b.blocker ?? t.blocker)) throw new ApiError(422, "Say what's blocking this task.", { blocker: "Required when blocked" });
  if (b.assignee_id && b.assignee_id !== t.assignee_id) {
    const au = await one(`select id from users where id=$1 and company_id=$2`, [b.assignee_id, ctx.company.id], c);
    if (!au) throw new ApiError(422, "Unknown assignee");
  }
  const sets = keys.map((k, i) => `${k}=$${i + 2}`);
  if (b.status === "done" && t.status !== "done") sets.push("completed_at=now()");
  if (b.status && b.status !== "done") sets.push("completed_at=null");
  if (b.status && b.status !== "blocked" && b.blocker === undefined) sets.push("blocker=null");
  const row = await one(`update tasks set ${sets.join(",")}, updated_at=now() where id=$1 returning *`, [id, ...keys.map((k) => b[k])], c);
  // Recurring: completing spawns the next occurrence once
  if (b.status === "done" && t.status !== "done" && t.recurrence) {
    const base = t.due_date ? new Date(t.due_date + "T00:00:00Z") : new Date();
    if (t.recurrence === "daily") base.setUTCDate(base.getUTCDate() + 1);
    if (t.recurrence === "weekly") base.setUTCDate(base.getUTCDate() + 7);
    if (t.recurrence === "monthly") base.setUTCMonth(base.getUTCMonth() + 1);
    await q(`insert into tasks(company_id, project_id, milestone_id, title, description, priority, assignee_id, creator_id, due_date, recurrence, recurrence_source_id, position)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11, extract(epoch from now()))`,
      [t.company_id, t.project_id, t.milestone_id, t.title, t.description, t.priority, t.assignee_id, t.creator_id, base.toISOString().slice(0, 10), t.recurrence, t.recurrence_source_id ?? t.id], c);
  }
  const changes: Record<string, any> = {};
  for (const k of keys) if (String(t[k]) !== String(row[k])) changes[k] = { from: t[k], to: row[k] };
  if (b.assignee_id && b.assignee_id !== t.assignee_id) await notify(c, ctx.company.id, [b.assignee_id], { kind: "assignment", title: `Task assigned to you: ${row.title}`, body: `By ${ctx.user.name}`, link: `/tasks/${id}` }, { exclude: ctx.user.id });
  if (b.status && b.status !== t.status && t.project_id) await activity(c, ctx, t.project_id, "task", id, `${ctx.user.name} moved "${t.title}" to ${b.status.replace("_", " ")}`, `/tasks/${id}`);
  if (b.status === "blocked") { const p = t.project_id ? await one(`select owner_id from projects where id=$1`, [t.project_id], c) : null; await notify(c, ctx.company.id, [p?.owner_id, t.creator_id], { kind: "blocked", title: `Blocked: ${t.title}`, body: b.blocker ?? t.blocker, link: `/tasks/${id}` }, { exclude: ctx.user.id }); }
  await audit(c, ctx, "task", id, "update", changes);
  return row;
}

export async function addComment(c: PoolClient, ctx: Ctx, taskId: string, bodyText: string) {
  const t = await one(`select * from tasks where id=$1 and company_id=$2`, [taskId, ctx.company.id], c);
  if (!t || !(await canViewTask(ctx, t))) throw new ApiError(404, "Task not found.");
  const cm = await one(`insert into task_comments(task_id, author_id, body) values ($1,$2,$3) returning *`, [taskId, ctx.user.id, bodyText], c);
  // @mentions by name: "@Priya Nair" or first name match
  const mentions = [...bodyText.matchAll(/@([A-Za-z][A-Za-z.]+(?: [A-Z][a-z]+)?)/g)].map((m) => m[1].toLowerCase());
  let mentioned: string[] = [];
  if (mentions.length) {
    const users = await q(`select id, lower(name) n from users where company_id=$1 and status='active'`, [ctx.company.id], c);
    mentioned = users.filter((u) => mentions.some((m) => u.n === m || u.n.split(" ")[0] === m)).map((u) => u.id);
    await notify(c, ctx.company.id, mentioned, { kind: "mention", title: `${ctx.user.name} mentioned you on "${t.title}"`, body: bodyText.slice(0, 140), link: `/tasks/${taskId}` }, { exclude: ctx.user.id });
  }
  await notify(c, ctx.company.id, [t.assignee_id, t.creator_id].filter((u) => !mentioned.includes(u)), { kind: "comment", title: `New comment on "${t.title}"`, body: bodyText.slice(0, 140), link: `/tasks/${taskId}` }, { exclude: ctx.user.id, email: false });
  return cm;
}
