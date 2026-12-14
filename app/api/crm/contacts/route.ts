import { z } from "zod";
import { api, body, zOptId, zOptText } from "@/lib/api";
import { requirePerm } from "@/lib/ctx";
import { insertRow } from "@/lib/services/crud";
export const POST = api(async (ctx, req) => { requirePerm(ctx, "crm.write");
  const b = await body(req, z.object({ crm_company_id: zOptId, name: z.string().min(2), title: zOptText, email: z.string().email().nullable().optional(), phone: zOptText }));
  return insertRow(ctx, "crm_contacts", [...Object.keys(b), "owner_id"], { ...b, owner_id: ctx.user.id }); }, { module: "crm" });
