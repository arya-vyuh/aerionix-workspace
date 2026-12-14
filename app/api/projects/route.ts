import { z } from "zod";
import { api, body, zMoney, zOptDate, zOptId, zOptText } from "@/lib/api";
import { q, tx } from "@/lib/db";
import { projectScopeSql, requirePerm } from "@/lib/ctx";
import { createProject } from "@/lib/services/work";
export const GET = api(async (ctx, req) => {
  const params: unknown[] = [ctx.company.id];
  const where = projectScopeSql(ctx, "p", params);
  return { projects: await q(`select p.* from projects p where p.company_id=$1 and ${where} order by p.created_at desc`, params) };
}, { module: "projects" });
export const POST = api(async (ctx, req) => {
  requirePerm(ctx, "projects.manage");
  const b = await body(req, z.object({ name: z.string().min(2).max(160), code: zOptText, description: zOptText, owner_id: zOptId, department_id: zOptId, start_date: zOptDate, due_date: zOptDate, budget: zMoney.nullable().optional(), member_ids: z.array(z.string().uuid()).optional() }));
  const p = await tx((c) => createProject(c, ctx, b));
  return { id: p.id, code: p.code };
}, { module: "projects" });
