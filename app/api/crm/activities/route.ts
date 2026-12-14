import { z } from "zod";
import { api, body, zOptId } from "@/lib/api";
import { requirePerm } from "@/lib/ctx";
import { insertRow } from "@/lib/services/crud";
export const POST = api(async (ctx, req) => { requirePerm(ctx, "crm.write");
  const b = await body(req, z.object({ crm_company_id: zOptId, contact_id: zOptId, opportunity_id: zOptId, lead_id: zOptId, kind: z.enum(["call", "email", "meeting", "note"]), summary: z.string().min(2).max(4000) }));
  return insertRow(ctx, "crm_activities", [...Object.keys(b), "author_id"], { ...b, author_id: ctx.user.id }); }, { module: "crm" });
