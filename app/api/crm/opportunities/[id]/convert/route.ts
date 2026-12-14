import { z } from "zod";
import { api, body, zMoney, zOptDate, zOptId, zOptText } from "@/lib/api";
import { tx } from "@/lib/db";
import { requireModule } from "@/lib/ctx";
import { opportunityToProject } from "@/lib/services/work";
export const POST = api<{ id: string }>(async (ctx, req, { id }) => {
  requireModule(ctx, "projects");
  const b = await body(req, z.object({ name: zOptText, owner_id: zOptId, department_id: zOptId, budget: zMoney.nullable().optional(), due_date: zOptDate }));
  return tx((c) => opportunityToProject(c, ctx, id, b));
}, { module: "crm" });
