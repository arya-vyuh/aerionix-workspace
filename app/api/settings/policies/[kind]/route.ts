import { z } from "zod";
import { api, audit, body, notFound } from "@/lib/api";
import { one, q, tx } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";
/** Replace the steps of an approval policy (thresholds, approver types). */
export const PUT = api<{ kind: string }>(async (ctx, req, { kind }) => {
  requireAdmin(ctx);
  const b = await body(req, z.object({ steps: z.array(z.object({ name: z.string().min(2), min_amount: z.coerce.number().min(0).default(0), approver_type: z.enum(["manager", "department_head", "project_owner", "role", "user"]), approver_role_key: z.string().nullable().optional(), approver_user_id: z.string().uuid().nullable().optional() })).min(1).max(6) }));
  const p = await one(`select id from approval_policies where company_id=$1 and kind=$2`, [ctx.company.id, kind]);
  if (!p) throw notFound("Policy");
  await tx(async (c) => {
    await q(`delete from approval_policy_steps where policy_id=$1`, [p.id], c);
    let n = 1;
    for (const s of b.steps) await q(`insert into approval_policy_steps(policy_id, step_no, name, min_amount, approver_type, approver_role_key, approver_user_id) values ($1,$2,$3,$4,$5,$6,$7)`, [p.id, n++, s.name, s.min_amount, s.approver_type, s.approver_role_key ?? null, s.approver_user_id ?? null], c);
    await audit(c, ctx, "approval_policy", p.id, "update", b);
  });
  return { ok: true };
});
