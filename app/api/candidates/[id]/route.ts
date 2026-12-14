import { z } from "zod";
import { api, body, zOptDate, zOptText } from "@/lib/api";
import { requirePerm } from "@/lib/ctx";
import { updateRow } from "@/lib/services/crud";
export const PATCH = api<{ id: string }>(async (ctx, req, { id }) => {
  requirePerm(ctx, "hr.recruit");
  const b = await body(req, z.object({ stage: z.enum(["applied", "screening", "interview", "offer", "rejected", "withdrawn"]).optional(), notes: zOptText, offered_title: zOptText, offered_start_date: zOptDate, expected_ctc: z.coerce.number().nullable().optional() }));
  return updateRow(ctx, "candidates", id, Object.keys(b), b);
}, { module: "hr" });
