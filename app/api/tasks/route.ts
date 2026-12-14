import { z } from "zod";
import { api, body, zOptDate, zOptId, zOptText } from "@/lib/api";
import { tx } from "@/lib/db";
import { createTask } from "@/lib/services/work";
export const POST = api(async (ctx, req) => {
  const b = await body(req, z.object({ title: z.string().min(2).max(300), description: zOptText, project_id: zOptId, milestone_id: zOptId, parent_id: zOptId, assignee_id: zOptId,
    priority: z.enum(["low", "medium", "high", "urgent"]).nullable().optional(), due_date: zOptDate, recurrence: z.enum(["daily", "weekly", "monthly"]).nullable().optional().or(z.literal("").transform(() => null)), status: z.enum(["todo", "in_progress", "blocked", "done"]).optional() }));
  const t = await tx((c) => createTask(c, ctx, { ...b, priority: b.priority ?? undefined }));
  return { id: t.id };
}, { module: "projects" });
