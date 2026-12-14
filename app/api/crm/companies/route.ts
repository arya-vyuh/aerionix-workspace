import { z } from "zod";
import { api, body, zOptId, zOptText } from "@/lib/api";
import { requirePerm } from "@/lib/ctx";
import { insertRow } from "@/lib/services/crud";
export const POST = api(async (ctx, req) => { requirePerm(ctx, "crm.write");
  const b = await body(req, z.object({ name: z.string().min(2), industry: zOptText, website: zOptText, city: zOptText, gstin: zOptText, owner_id: zOptId, notes: zOptText }));
  return insertRow(ctx, "crm_companies", Object.keys(b), { ...b, owner_id: b.owner_id ?? ctx.user.id }); }, { module: "crm" });
