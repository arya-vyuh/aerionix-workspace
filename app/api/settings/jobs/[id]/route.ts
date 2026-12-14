import { api, audit } from "@/lib/api";
import { one } from "@/lib/db";
import { ApiError } from "@/lib/ctx";
import { requireAdmin } from "@/lib/admin";
/** Retry a failed job. Jobs are idempotent by design (dedupe keys / state checks). */
export const POST = api<{ id: string }>(async (ctx, _req, { id }) => {
  requireAdmin(ctx, "jobs.manage");
  const j = await one(`update jobs set status='queued', run_at=now(), attempts=0, last_error=null where id=$1 and company_id=$2 and status='failed' returning id`, [id, ctx.company.id]);
  if (!j) throw new ApiError(409, "Only failed jobs can be retried.");
  await audit(undefined as any, ctx, "job", id, "retry");
  return { ok: true };
});
