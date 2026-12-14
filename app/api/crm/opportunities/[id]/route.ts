import { z } from "zod";
import { api, body, zOptDate, zOptText } from "@/lib/api";
import { tx } from "@/lib/db";
import { setOpportunityStage } from "@/lib/services/work";
import { updateRow } from "@/lib/services/crud";
import { requirePerm } from "@/lib/ctx";
export const PATCH = api<{ id: string }>(async (ctx, req, { id }) => {
  const b = await body(req, z.object({ stage: z.enum(["qualification", "proposal", "negotiation", "won", "lost"]).optional(), lost_reason: zOptText, follow_up_on: zOptDate, amount: z.coerce.number().min(0).optional(), probability: z.coerce.number().int().min(0).max(100).optional() }));
  const { stage, lost_reason, ...rest } = b;
  if (Object.values(rest).some((v) => v !== undefined)) { requirePerm(ctx, "crm.write"); await updateRow(ctx, "opportunities", id, Object.keys(rest), rest); }
  if (stage) return tx((c) => setOpportunityStage(c, ctx, id, stage, lost_reason));
  return { ok: true };
}, { module: "crm" });
