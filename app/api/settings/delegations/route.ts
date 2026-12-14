import { z } from "zod";
import { api, audit, body, zDate, zOptText } from "@/lib/api";
import { one } from "@/lib/db";
import { ApiError, isAdmin } from "@/lib/ctx";
/** Delegate my approvals (or, for admins, someone else's) to another user for a date range. */
export const POST = api(async (ctx, req) => {
  const b = await body(req, z.object({ from_user_id: z.string().uuid().optional(), to_user_id: z.string().uuid(), starts_on: zDate, ends_on: zDate, note: zOptText }));
  const from = b.from_user_id ?? ctx.user.id;
  if (from !== ctx.user.id && !isAdmin(ctx)) throw new ApiError(403, "You can only delegate your own approvals.");
  if (from === b.to_user_id) throw new ApiError(422, "Pick someone else.", { to_user_id: "Can't delegate to the same person" });
  const to = await one(`select 1 from users where id=$1 and company_id=$2 and status='active'`, [b.to_user_id, ctx.company.id]);
  if (!to) throw new ApiError(422, "Unknown user", { to_user_id: "Unknown user" });
  if (b.ends_on < b.starts_on) throw new ApiError(422, "End date is before start.", { ends_on: "Must be after start" });
  const d = await one(`insert into delegations(company_id, from_user_id, to_user_id, starts_on, ends_on, note) values ($1,$2,$3,$4,$5,$6) returning id`, [ctx.company.id, from, b.to_user_id, b.starts_on, b.ends_on, b.note ?? null]);
  await audit(undefined as any, ctx, "delegation", d.id, "create", b);
  return { id: d.id };
});
