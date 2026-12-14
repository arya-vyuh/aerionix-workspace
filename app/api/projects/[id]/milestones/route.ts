import { z } from "zod";
import { activity, api, audit, body, notify, zOptDate, zOptId } from "@/lib/api";
import { one, tx } from "@/lib/db";
import { ApiError, canManageProject } from "@/lib/ctx";
import { loadProject } from "@/lib/services/work";
export const POST = api<{ id: string }>(async (ctx, req, { id }) => {
  const p = await loadProject(ctx, id);
  if (!canManageProject(ctx, p)) throw new ApiError(403, "Only the owner or a manager can add milestones.");
  const b = await body(req, z.object({ name: z.string().min(2).max(160), due_date: zOptDate, owner_id: zOptId }));
  return tx(async (c) => {
    const m = await one(`insert into milestones(company_id, project_id, name, due_date, owner_id) values ($1,$2,$3,$4,$5) returning *`, [ctx.company.id, id, b.name, b.due_date ?? null, b.owner_id ?? null], c);
    await activity(c, ctx, id, "milestone", m.id, `Milestone added: ${b.name}`);
    if (b.owner_id) await notify(c, ctx.company.id, [b.owner_id], { kind: "assignment", title: `Milestone assigned: ${b.name}`, link: `/projects/${id}` }, { exclude: ctx.user.id });
    await audit(c, ctx, "milestone", m.id, "create", b);
    return { id: m.id };
  });
}, { module: "projects" });
