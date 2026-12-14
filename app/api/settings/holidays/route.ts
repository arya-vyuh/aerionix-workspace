import { z } from "zod";
import { api, body, zDate } from "@/lib/api";
import { ApiError, can } from "@/lib/ctx";
import { insertRow } from "@/lib/services/crud";
export const POST = api(async (ctx, req) => {
  if (!can(ctx, "leave.manage")) throw new ApiError(403, "Only HR can manage holidays.");
  const b = await body(req, z.object({ date: zDate, name: z.string().min(2), optional: z.boolean().optional() }));
  return insertRow(ctx, "holidays", Object.keys(b), b);
}, { module: "hr" });
