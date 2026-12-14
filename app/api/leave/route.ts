import { z } from "zod";
import { api, body, zDate, zOptText } from "@/lib/api";
import { tx } from "@/lib/db";
import { submitLeave } from "@/lib/services/people";
export const POST = api(async (ctx, req) => {
  const b = await body(req, z.object({ leave_type_id: z.string().uuid("Choose a leave type"), start_date: zDate, end_date: zDate, half_day: z.boolean().optional(), reason: zOptText }));
  const lr = await tx((c) => submitLeave(c, ctx, b));
  return { id: lr.id, days: lr.days };
}, { module: "hr" });
