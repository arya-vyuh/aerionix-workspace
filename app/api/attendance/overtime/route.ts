import { z } from "zod";
import { api, body, zDate } from "@/lib/api";
import { tx } from "@/lib/db";
import { requestOvertime } from "@/lib/services/people";
export const POST = api(async (ctx, req) => {
  const b = await body(req, z.object({ work_date: zDate, minutes: z.coerce.number().int().min(15).max(960), reason: z.string().min(5).max(1000) }));
  const r = await tx((c) => requestOvertime(c, ctx, b)); return { id: r.id };
}, { module: "attendance" });
