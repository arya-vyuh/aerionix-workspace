import { z } from "zod";
import { api, body, zDate, zOptId } from "@/lib/api";
import { tx } from "@/lib/db";
import { submitExpense } from "@/lib/services/finance";
export const POST = api(async (ctx, req) => {
  const b = await body(req, z.object({ project_id: zOptId, category: z.string().min(2).max(60), description: z.string().min(2).max(300), amount: z.coerce.number().positive(), spent_on: zDate }));
  const e = await tx((c) => submitExpense(c, ctx, b));
  return { id: e.id };
}, { module: "finance" });
