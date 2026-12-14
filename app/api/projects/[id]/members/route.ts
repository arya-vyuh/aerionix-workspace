import { z } from "zod";
import { api, audit, body } from "@/lib/api";
import { q } from "@/lib/db";
import { ApiError, canManageProject } from "@/lib/ctx";
import { loadProject } from "@/lib/services/work";
export const POST = api<{ id: string }>(async (ctx, req, { id }) => {
  const p = await loadProject(ctx, id);
  if (!canManageProject(ctx, p)) throw new ApiError(403, "Only the owner or a manager can change members.");
  const b = await body(req, z.object({ user_id: z.string().uuid(), remove: z.boolean().optional() }));
  if (b.remove) await q(`delete from project_members where project_id=$1 and user_id=$2 and role<>'owner'`, [id, b.user_id]);
  else await q(`insert into project_members(project_id, user_id) select $1, id from users where id=$2 and company_id=$3 on conflict do nothing`, [id, b.user_id, ctx.company.id]);
  await audit(undefined as any, ctx, "project", id, b.remove ? "member.remove" : "member.add", { user_id: b.user_id });
  return { ok: true };
}, { module: "projects" });
