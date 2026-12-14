import { PoolClient } from "pg";
import { ApiError, Ctx } from "./ctx";
import { one, q } from "./db";
import { audit, notify } from "./api";
import { onDecision } from "./approval-hooks";
import type { ApprovalKind } from "./catalog";

export type NewApproval = {
  kind: ApprovalKind;
  entityType: string;
  entityId: string;
  title: string;
  amount?: number | null;
  link: string;
  departmentId?: string | null;
  projectId?: string | null;
};

async function activeDelegate(c: PoolClient, companyId: string, userId: string): Promise<string | null> {
  const d = await one(`select to_user_id from delegations where company_id=$1 and from_user_id=$2
                        and current_date between starts_on and ends_on order by created_at desc limit 1`, [companyId, userId], c);
  return d?.to_user_id ?? null;
}

async function superAdmins(c: PoolClient, companyId: string): Promise<string[]> {
  const r = await q(`select distinct ur.user_id from user_roles ur join roles r on r.id=ur.role_id join users u on u.id=ur.user_id
                     where ur.company_id=$1 and r.key='super_admin' and u.status='active' order by 1`, [companyId], c);
  return r.map((x) => x.user_id);
}

async function managerUser(c: PoolClient, companyId: string, userId: string): Promise<string | null> {
  const r = await one(`select m.user_id from employees e join employees m on m.id=e.manager_id
                       where e.user_id=$1 and e.company_id=$2`, [userId, companyId], c);
  return r?.user_id ?? null;
}

/** Resolve the approvers for a request according to the company policy and thresholds. */
export async function resolveSteps(c: PoolClient, companyId: string, requesterId: string, a: NewApproval) {
  const steps = await q(`select s.* from approval_policy_steps s join approval_policies p on p.id=s.policy_id
                         where p.company_id=$1 and p.kind=$2 and p.active order by s.step_no`, [companyId, a.kind], c);
  const amount = a.amount ?? 0;
  const applicable = steps.filter((s) => amount >= Number(s.min_amount));
  if (!applicable.length) applicable.push({ name: "Reporting manager", approver_type: "manager" });
  const reqEmp = await one(`select id, department_id from employees where user_id=$1 and company_id=$2`, [requesterId, companyId], c);
  const deptId = a.departmentId ?? reqEmp?.department_id ?? null;
  const out: { name: string; approver: string; note?: string }[] = [];
  const used = new Set<string>();

  for (const s of applicable) {
    let candidates: string[] = [];
    if (s.approver_type === "manager") {
      const m = await managerUser(c, companyId, requesterId); if (m) candidates.push(m);
    } else if (s.approver_type === "department_head") {
      const d = deptId ? await one(`select head_user_id from departments where id=$1 and company_id=$2`, [deptId, companyId], c) : null;
      if (d?.head_user_id) candidates.push(d.head_user_id);
      const m = await managerUser(c, companyId, requesterId); if (m) candidates.push(m);
    } else if (s.approver_type === "project_owner") {
      const p = a.projectId ? await one(`select owner_id from projects where id=$1 and company_id=$2`, [a.projectId, companyId], c) : null;
      if (p?.owner_id) candidates.push(p.owner_id);
    } else if (s.approver_type === "role") {
      const r = await q(`select ur.user_id, r.approval_limit, ur.scope_type, ur.scope_id from user_roles ur join roles r on r.id=ur.role_id
                         join users u on u.id=ur.user_id where ur.company_id=$1 and r.key=$2 and u.status='active'
                         order by (ur.scope_type='company') desc, u.created_at`, [companyId, s.approver_role_key], c);
      candidates = r.filter((x) => (x.approval_limit == null || Number(x.approval_limit) >= amount)
          && (x.scope_type === "company" || (x.scope_type === "department" && x.scope_id === deptId)))
        .map((x) => x.user_id);
    } else if (s.approver_type === "user" && s.approver_user_id) {
      candidates.push(s.approver_user_id);
    }
    // Prevent self-approval: drop the requester; escalate to their manager, then super admins.
    let pick = candidates.find((u) => u !== requesterId);
    let note: string | undefined;
    if (!pick) {
      const m = await managerUser(c, companyId, requesterId);
      const admins = await superAdmins(c, companyId);
      pick = [m, ...admins].find((u) => u && u !== requesterId) ?? undefined;
      note = "Escalated: the usual approver is the requester or unavailable.";
    }
    if (!pick) throw new ApiError(409, `No eligible approver for step "${s.name}". Ask an admin to configure approvers.`);
    if (used.has(pick)) continue; // same person already approves an earlier step
    used.add(pick);
    out.push({ name: s.name, approver: pick, note });
  }
  return out;
}

export async function createApproval(c: PoolClient, ctx: Ctx, a: NewApproval) {
  const steps = await resolveSteps(c, ctx.company.id, ctx.user.id, a);
  const r = await one(`insert into approval_requests(company_id, kind, entity_type, entity_id, title, amount, requester_id, current_step, link)
                       values ($1,$2,$3,$4,$5,$6,$7,1,$8) returning *`,
    [ctx.company.id, a.kind, a.entityType, a.entityId, a.title, a.amount ?? null, ctx.user.id, a.link], c);
  await insertSteps(c, ctx.company.id, r.id, 1, steps);
  await q(`insert into approval_events(request_id, actor_id, action, comment) values ($1,$2,'submitted',$3)`,
    [r.id, ctx.user.id, steps.map((s, i) => `Step ${i + 1}: ${s.name}${s.note ? ` (${s.note})` : ""}`).join("; ")], c);
  await audit(c, ctx, "approval_request", r.id, "create", { kind: a.kind, entity: `${a.entityType}:${a.entityId}`, amount: a.amount });
  return r;
}

async function insertSteps(c: PoolClient, companyId: string, requestId: string, round: number, steps: { name: string; approver: string }[]) {
  for (let i = 0; i < steps.length; i++) {
    const delegate = await activeDelegate(c, companyId, steps[i].approver);
    await q(`insert into approval_steps(request_id, round, step_no, name, approver_id, delegate_id, status) values ($1,$2,$3,$4,$5,$6,$7)`,
      [requestId, round, i + 1, steps[i].name, steps[i].approver, delegate, i === 0 ? "pending" : "waiting"], c);
  }
  const first = steps[0];
  const r = await one(`select title, link, kind from approval_requests where id=$1`, [requestId], c);
  const delegate = await activeDelegate(c, companyId, first.approver);
  await notify(c, companyId, [first.approver, delegate], { kind: "approval", title: `Approval needed: ${r.title}`, body: `Step 1: ${first.name}`, link: `/approvals/${requestId}` });
}

export async function actOnApproval(c: PoolClient, ctx: Ctx, requestId: string, action: "approve" | "reject", comment?: string | null) {
  const r = await one(`select * from approval_requests where id=$1 and company_id=$2 for update`, [requestId, ctx.company.id], c);
  if (!r) throw new ApiError(404, "Approval request not found.");
  if (r.status !== "pending") throw new ApiError(409, `This request is already ${r.status}.`);
  if (r.requester_id === ctx.user.id) throw new ApiError(403, "You can't approve or reject your own request.");
  const step = await one(`select * from approval_steps where request_id=$1 and round=$2 and status='pending' order by step_no limit 1 for update`, [requestId, r.round], c);
  if (!step) throw new ApiError(409, "No pending step on this request.");
  const liveDelegate = await activeDelegate(c, ctx.company.id, step.approver_id);
  const allowed = [step.approver_id, step.delegate_id, liveDelegate].filter(Boolean);
  if (!allowed.includes(ctx.user.id)) throw new ApiError(403, "This request is waiting on someone else.");
  if (action === "reject" && !comment?.trim()) throw new ApiError(422, "A rejection reason is required.", { comment: "Required" });

  await q(`update approval_steps set status=$2, acted_by=$3, acted_at=now(), comment=$4 where id=$1`,
    [step.id, action === "approve" ? "approved" : "rejected", ctx.user.id, comment ?? null], c);
  const onBehalf = ctx.user.id !== step.approver_id ? " (as delegate)" : "";
  await q(`insert into approval_events(request_id, actor_id, action, comment) values ($1,$2,$3,$4)`,
    [requestId, ctx.user.id, (action === "approve" ? "approved" : "rejected") + ` step ${step.step_no}${onBehalf}`, comment ?? null], c);

  let final: "approved" | "rejected" | null = null;
  if (action === "reject") {
    await q(`update approval_steps set status='cancelled' where request_id=$1 and round=$2 and status='waiting'`, [requestId, r.round], c);
    final = "rejected";
  } else {
    const next = await one(`select * from approval_steps where request_id=$1 and round=$2 and status='waiting' order by step_no limit 1`, [requestId, r.round], c);
    if (next) {
      await q(`update approval_steps set status='pending' where id=$1`, [next.id], c);
      await q(`update approval_requests set current_step=$2, updated_at=now() where id=$1`, [requestId, next.step_no], c);
      const delegate = await activeDelegate(c, ctx.company.id, next.approver_id);
      await notify(c, ctx.company.id, [next.approver_id, delegate], { kind: "approval", title: `Approval needed: ${r.title}`, body: `Step ${next.step_no}: ${next.name}`, link: `/approvals/${requestId}` });
    } else final = "approved";
  }
  if (final) {
    await q(`update approval_requests set status=$2, current_step=null, decided_at=now(), updated_at=now() where id=$1`, [requestId, final], c);
    await onDecision(c, ctx, { ...r, status: final }, final, comment ?? null);
    await notify(c, ctx.company.id, [r.requester_id], {
      kind: "approval_decision",
      title: `${final === "approved" ? "Approved" : "Rejected"}: ${r.title}`,
      body: final === "rejected" ? `Reason: ${comment}` : undefined, link: r.link,
    });
  }
  await audit(c, ctx, "approval_request", requestId, action, { step: step.step_no, comment });
  return { status: final ?? "pending" };
}

export async function resubmitApproval(c: PoolClient, ctx: Ctx, requestId: string, note?: string | null, newAmount?: number | null) {
  const r = await one(`select * from approval_requests where id=$1 and company_id=$2 for update`, [requestId, ctx.company.id], c);
  if (!r) throw new ApiError(404, "Approval request not found.");
  if (r.requester_id !== ctx.user.id) throw new ApiError(403, "Only the requester can resubmit.");
  if (r.status !== "rejected") throw new ApiError(409, "Only rejected requests can be resubmitted.");
  const amount = newAmount ?? r.amount;
  const steps = await resolveSteps(c, ctx.company.id, ctx.user.id, { kind: r.kind, entityType: r.entity_type, entityId: r.entity_id, title: r.title, amount, link: r.link });
  const round = r.round + 1;
  await q(`update approval_requests set status='pending', round=$2, current_step=1, amount=$3, decided_at=null, updated_at=now() where id=$1`, [requestId, round, amount], c);
  await q(`insert into approval_events(request_id, actor_id, action, comment) values ($1,$2,'resubmitted',$3)`, [requestId, ctx.user.id, note ?? null], c);
  await insertSteps(c, ctx.company.id, requestId, round, steps);
  await onDecision(c, ctx, r, "resubmitted", note ?? null);
  await audit(c, ctx, "approval_request", requestId, "resubmit", { note, amount });
  return { status: "pending", round };
}

export async function withdrawApproval(c: PoolClient, ctx: Ctx, requestId: string) {
  const r = await one(`select * from approval_requests where id=$1 and company_id=$2 for update`, [requestId, ctx.company.id], c);
  if (!r) throw new ApiError(404, "Approval request not found.");
  if (r.requester_id !== ctx.user.id) throw new ApiError(403, "Only the requester can withdraw.");
  if (r.status !== "pending") throw new ApiError(409, "Only pending requests can be withdrawn.");
  await q(`update approval_requests set status='withdrawn', current_step=null, updated_at=now() where id=$1`, [requestId], c);
  await q(`update approval_steps set status='cancelled' where request_id=$1 and status in ('pending','waiting')`, [requestId], c);
  await q(`insert into approval_events(request_id, actor_id, action) values ($1,$2,'withdrawn')`, [requestId, ctx.user.id], c);
  await onDecision(c, ctx, r, "withdrawn", null);
  return { status: "withdrawn" };
}

/** Who the request currently waits on, and history — for detail pages. */
export async function approvalDetail(companyId: string, id: string) {
  const r = await one(`select a.*, u.name requester_name from approval_requests a join users u on u.id=a.requester_id where a.id=$1 and a.company_id=$2`, [id, companyId]);
  if (!r) return null;
  const steps = await q(`select s.*, u.name approver_name, d.name delegate_name, x.name acted_by_name from approval_steps s
                          join users u on u.id=s.approver_id left join users d on d.id=s.delegate_id left join users x on x.id=s.acted_by
                          where request_id=$1 order by round, step_no`, [id]);
  const events = await q(`select e.*, u.name actor_name from approval_events e left join users u on u.id=e.actor_id where request_id=$1 order by at, id`, [id]);
  const current = steps.find((s) => s.round === r.round && s.status === "pending");
  return {
    ...r, steps, events,
    current_owner: current ? (current.delegate_name ? `${current.approver_name} (delegated to ${current.delegate_name})` : current.approver_name) : r.status === "rejected" ? r.requester_name : null,
    next_action: r.status === "pending" ? `${current?.name}: approve or reject` : r.status === "rejected" ? "Requester may edit and resubmit" : r.status === "approved" ? "Complete" : "Withdrawn",
  };
}

/** SQL for the approvals inbox: pending steps where the user is approver, delegate, or live delegate. */
export const INBOX_SQL = `
  select a.*, s.name step_name, s.step_no, u.name requester_name, s.approver_id
    from approval_steps s join approval_requests a on a.id = s.request_id and a.round = s.round
    join users u on u.id = a.requester_id
   where a.company_id = $1 and a.status='pending' and s.status='pending' and a.requester_id <> $2
     and (s.approver_id = $2 or s.delegate_id = $2 or s.approver_id in (
          select from_user_id from delegations where company_id=$1 and to_user_id=$2 and current_date between starts_on and ends_on))`;
