import { can, Ctx, projectScopeSql } from "../ctx";
import { one, q } from "../db";
import { INBOX_SQL } from "../approvals";
import { attendanceState } from "./people";
import { companyFinancials } from "./finance";

export async function myWorkSummary(ctx: Ctx) {
  const [tasks, inbox, myReqs, att, interviews, waiting] = await Promise.all([
    ctx.modules.has("projects") ? q(`select t.*, p.code project_code, (t.due_date < current_date) overdue from tasks t left join projects p on p.id=t.project_id
                                     where t.assignee_id=$1 and t.status<>'done' order by (t.due_date is null), t.due_date, t.priority desc`, [ctx.user.id]) : Promise.resolve([]),
    one(`select count(*)::int n from (${INBOX_SQL}) x`, [ctx.company.id, ctx.user.id]),
    q(`select a.id, a.title, a.kind, a.status, a.updated_at, (select u.name from approval_steps s join users u on u.id=s.approver_id where s.request_id=a.id and s.round=a.round and s.status='pending' limit 1) waiting_on
       from approval_requests a where a.requester_id=$1 and (a.status='pending' or a.updated_at > now() - interval '14 days') order by a.updated_at desc limit 8`, [ctx.user.id]),
    ctx.modules.has("attendance") ? attendanceState(ctx) : Promise.resolve(null),
    ctx.modules.has("hr") ? q(`select i.id, i.scheduled_at, c.name candidate, c.id cid from interviews i join candidates c on c.id=i.candidate_id where i.interviewer_id=$1 and i.status='scheduled' and i.scheduled_at > now() - interval '1 hour' order by i.scheduled_at limit 5`, [ctx.user.id]) : Promise.resolve([]),
    ctx.modules.has("projects") ? q(`select t.id, t.title, t.status, u.name assignee_name, t.due_date from tasks t join users u on u.id=t.assignee_id where t.creator_id=$1 and t.assignee_id<>$1 and t.status<>'done' order by t.due_date nulls last limit 8`, [ctx.user.id]) : Promise.resolve([]),
  ]);
  const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  return {
    tasks, today: tasks.filter((t) => t.due_date && t.due_date <= today || t.status === "in_progress"), overdue: tasks.filter((t) => t.overdue), blocked: tasks.filter((t) => t.status === "blocked"),
    inbox: inbox.n, myReqs, pendingReqs: myReqs.filter((r) => r.status === "pending"), att, interviews, waiting,
  };
}

export async function teamSummary(ctx: Ctx) {
  const isMgr = ctx.teamUserIds.length > 0 || can(ctx, "projects.manage");
  if (!isMgr) return null;
  const pp: unknown[] = [ctx.company.id];
  const ps = projectScopeSql(ctx, "p", pp);
  const team = ctx.teamUserIds;
  const [overdue, blockedProjects, blockedTasks, onLeave] = await Promise.all([
    ctx.modules.has("projects") ? q(`select t.id, t.title, t.due_date, u.name assignee_name, p.code from tasks t join users u on u.id=t.assignee_id left join projects p on p.id=t.project_id
          where t.company_id=$1 and t.status<>'done' and t.due_date < current_date and (t.assignee_id = any($2::uuid[]) or t.project_id in (select p.id from projects p where p.owner_id=$3)) order by t.due_date limit 20`, [ctx.company.id, team, ctx.user.id]) : [],
    ctx.modules.has("projects") ? q(`select p.id, p.code, p.name, p.status, p.health from projects p where p.company_id=$1 and (p.status='blocked' or p.health='off_track') and ${ps} order by p.code`, pp) : [],
    ctx.modules.has("projects") ? q(`select t.id, t.title, t.blocker, u.name assignee_name from tasks t join users u on u.id=t.assignee_id where t.company_id=$1 and t.status='blocked' and (t.assignee_id = any($2::uuid[]) or t.project_id in (select id from projects where owner_id=$3)) limit 10`, [ctx.company.id, team, ctx.user.id]) : [],
    ctx.modules.has("hr") ? q(`select e.name, l.start_date, l.end_date from leave_requests l join employees e on e.id=l.employee_id where l.status='approved' and current_date between l.start_date and l.end_date and e.user_id = any($1::uuid[])`, [team]) : [],
  ]);
  return { overdue, blockedProjects, blockedTasks, onLeave, teamSize: team.length };
}

export async function companySummary(ctx: Ctx) {
  if (!can(ctx, "reports.company")) return null;
  const co = ctx.company.id;
  const [health, spend, pipeline, fin, poOpen] = await Promise.all([
    ctx.modules.has("projects") ? q(`select health, count(*)::int n from projects where company_id=$1 and status not in ('completed','cancelled') group by health`, [co]) : [],
    ctx.modules.has("projects") ? q(`select p.id, p.code, p.name, p.budget,
        coalesce((select sum(b.subtotal) from vendor_bills b where b.project_id=p.id and b.status<>'void'),0)
        + coalesce((select sum(amount) from expenses where project_id=p.id and status in ('approved','reimbursed')),0)
        + coalesce((select sum(-qty*unit_cost) from stock_movements where project_id=p.id and charge_to_project and kind in ('issue','return')),0) actual,
        coalesce((select sum((pl.qty_ordered-pl.qty_billed)*pl.unit_price) from po_lines pl join purchase_orders o on o.id=pl.po_id where o.project_id=p.id and o.status not in ('draft','cancelled')),0) open_commit
        from projects p where p.company_id=$1 and p.status not in ('completed','cancelled') order by p.budget desc limit 8`, [co]) : [],
    ctx.modules.has("crm") ? q(`select stage, count(*)::int n, coalesce(sum(amount),0) amount, coalesce(sum(amount*probability/100.0),0) weighted from opportunities where company_id=$1 group by stage`, [co]) : [],
    ctx.modules.has("finance") ? companyFinancials(co) : null,
    ctx.modules.has("purchasing") ? one(`select count(distinct o.id)::int n, coalesce(sum((pl.qty_ordered-pl.qty_billed)*pl.unit_price),0) open_commit from purchase_orders o join po_lines pl on pl.po_id=o.id where o.company_id=$1 and o.status not in ('draft','cancelled','closed')`, [co]) : null,
  ]);
  return { health, spend, pipeline, fin, poOpen };
}
