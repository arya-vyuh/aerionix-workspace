import { z } from "zod";
import { api, body, zOptId, zOptText } from "@/lib/api";
import { requireAdmin } from "@/lib/admin";
import { insertRow, updateRow } from "@/lib/services/crud";
const S = z.object({ id: z.string().uuid().optional(), name: z.string().min(2).max(80), code: zOptText, head_user_id: zOptId, parent_id: zOptId });
export const POST = api(async (ctx, req) => {
  requireAdmin(ctx);
  const { id, ...b } = await body(req, S);
  if (id) return updateRow(ctx, "departments", id, Object.keys(b), b);
  return insertRow(ctx, "departments", Object.keys(b), b);
});
