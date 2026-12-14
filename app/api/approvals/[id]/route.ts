import { z } from "zod";
import { api, body } from "@/lib/api";
import { tx, one } from "@/lib/db";
import { actOnApproval, approvalDetail, resubmitApproval, withdrawApproval } from "@/lib/approvals";
import { ApiError, requireModule } from "@/lib/ctx";
import { APPROVAL_KIND_MODULE, ApprovalKind } from "@/lib/catalog";
import { canViewApproval } from "@/lib/services/approvals-access";

export const GET = api<{ id: string }>(async (ctx, _req, { id }) => {
  const d = await approvalDetail(ctx.company.id, id);
  if (!d || !(await canViewApproval(ctx, d))) throw new ApiError(404, "Not found");
  return d;
});

/** action: approve | reject | resubmit | withdraw */
export const POST = api<{ id: string }>(async (ctx, req, { id }) => {
  const b = await body(req, z.object({ action: z.enum(["approve", "reject", "resubmit", "withdraw"]), comment: z.string().max(2000).nullable().optional() }));
  const r = await one(`select kind from approval_requests where id=$1 and company_id=$2`, [id, ctx.company.id]);
  if (!r) throw new ApiError(404, "Not found");
  requireModule(ctx, APPROVAL_KIND_MODULE[r.kind as ApprovalKind]);
  return tx(async (c) => {
    if (b.action === "approve" || b.action === "reject") return actOnApproval(c, ctx, id, b.action, b.comment);
    if (b.action === "resubmit") return resubmitApproval(c, ctx, id, b.comment);
    return withdrawApproval(c, ctx, id);
  });
});
