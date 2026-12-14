import { z } from "zod";
import { api, audit, body, zMoney, zOptDate, zOptId, zOptText } from "@/lib/api";
import { one } from "@/lib/db";
import { ApiError, canManageProject } from "@/lib/ctx";
import { loadProject } from "@/lib/services/work";
export const GET = api<{ id: string }>(async (ctx, _req, { id }) => loadProject(ctx, id), { module: "projects" });
export const PATCH = api<{ id: string }>(async (ctx, req, { id }) => {
  const p = await loadProject(ctx, id);
  if (!canManageProject(ctx, p)) throw new ApiError(403, "Only the owner or a manager can edit this project.");
  const b = await body(req, z.object({ name: z.string().min(2).optional(), description: zOptText, owner_id: zOptId, status: z.enum(["planned", "active", "blocked", "on_hold", "completed", "cancelled"]).optional(), health: z.enum(["on_track", "at_risk", "off_track"]).optional(), start_date: zOptDate, due_date: zOptDate, budget: zMoney.optional() }));
  const keys = Object.keys(b).filter((k) => (b as any)[k] !== undefined);
  if (!keys.length) return { ok: true };
  await one(`update projects set ${keys.map((k, i) => `${k}=$${i + 2}`).join(",")} where id=$1`, [id, ...keys.map((k) => (b as any)[k])]);
  await audit(undefined as any, ctx, "project", id, "update", Object.fromEntries(keys.map((k) => [k, { from: p[k], to: (b as any)[k] }])));
  return { ok: true };
}, { module: "projects" });
