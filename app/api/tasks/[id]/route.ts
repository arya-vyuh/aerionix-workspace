import { z } from "zod";
import { api, body, notFound, zOptDate, zOptId, zOptText } from "@/lib/api";
import { one, tx } from "@/lib/db";
import { canViewTask, updateTask } from "@/lib/services/work";
export const GET = api<{ id: string }>(async (ctx, _req, { id }) => {
  const t = await one(`select * from tasks where id=$1 and company_id=$2`, [id, ctx.company.id]);
  if (!t || !(await canViewTask(ctx, t))) throw notFound("Task");
  return t;
}, { module: "projects" });
export const PATCH = api<{ id: string }>(async (ctx, req, { id }) => {
  const b = await body(req, z.object({ title: z.string().min(2).optional(), description: zOptText, status: z.enum(["todo", "in_progress", "blocked", "done"]).optional(), priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
    assignee_id: zOptId, due_date: zOptDate, blocker: zOptText, milestone_id: zOptId, recurrence: z.enum(["daily", "weekly", "monthly"]).nullable().optional(), position: z.number().optional() }));
  return tx((c) => updateTask(c, ctx, id, b));
}, { module: "projects" });
