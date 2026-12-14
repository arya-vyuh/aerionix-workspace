import { Ctx, isAdmin, can } from "../ctx";
import { one } from "../db";

/** Requester, any approver on the request, admins, or HR (for leave) may view an approval. */
export async function canViewApproval(ctx: Ctx, r: { id: string; requester_id: string; kind: string; steps?: any[] }) {
  if (r.requester_id === ctx.user.id || isAdmin(ctx)) return true;
  if (r.steps?.some((s) => s.approver_id === ctx.user.id || s.delegate_id === ctx.user.id || s.acted_by === ctx.user.id)) return true;
  const d = await one(`select 1 from approval_steps s join delegations d on d.from_user_id=s.approver_id and d.to_user_id=$2 and current_date between d.starts_on and d.ends_on where s.request_id=$1 limit 1`, [r.id, ctx.user.id]);
  if (d) return true;
  if (r.kind === "leave" || r.kind === "attendance") return can(ctx, "hr.confidential");
  if (r.kind === "purchase") return can(ctx, "purchasing.read") || can(ctx, "reports.company");
  if (r.kind === "expense") return can(ctx, "finance.bills");
  return false;
}
