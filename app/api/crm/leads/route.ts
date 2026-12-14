import { z } from "zod";
import { api, body, zOptDate, zOptId, zOptText } from "@/lib/api";
import { requirePerm } from "@/lib/ctx";
import { insertRow } from "@/lib/services/crud";
export const POST = api(async (ctx, req) => { requirePerm(ctx, "crm.write");
  const b = await body(req, z.object({ name: z.string().min(2), organisation: zOptText, email: z.string().email().nullable().optional(), phone: zOptText, source: zOptText, owner_id: zOptId, follow_up_on: zOptDate }));
  return insertRow(ctx, "leads", Object.keys(b), { ...b, owner_id: b.owner_id ?? ctx.user.id }); }, { module: "crm" });
