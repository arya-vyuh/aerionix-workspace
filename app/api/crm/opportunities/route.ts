import { z } from "zod";
import { api, body, zMoney, zOptDate, zOptId } from "@/lib/api";
import { requirePerm } from "@/lib/ctx";
import { insertRow } from "@/lib/services/crud";
export const POST = api(async (ctx, req) => { requirePerm(ctx, "crm.write");
  const b = await body(req, z.object({ name: z.string().min(2), crm_company_id: zOptId, contact_id: zOptId, amount: zMoney, probability: z.coerce.number().int().min(0).max(100).optional(), expected_close: zOptDate, owner_id: zOptId, follow_up_on: zOptDate }));
  return insertRow(ctx, "opportunities", Object.keys(b), { ...b, owner_id: b.owner_id ?? ctx.user.id }); }, { module: "crm" });
