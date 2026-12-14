import { z } from "zod";
import { api, body, zOptDate, zOptId, zOptText } from "@/lib/api";
import { requirePerm } from "@/lib/ctx";
import { insertRow } from "@/lib/services/crud";
export const POST = api(async (ctx, req) => {
  requirePerm(ctx, "hr.recruit");
  const b = await body(req, z.object({ opening_id: zOptId, name: z.string().min(2), email: z.string().email().nullable().optional(), phone: zOptText, source: zOptText, expected_ctc: z.coerce.number().nullable().optional(), offered_title: zOptText, offered_start_date: zOptDate, notes: zOptText }));
  return insertRow(ctx, "candidates", Object.keys(b), b);
}, { module: "hr" });
