import { z } from "zod";
import { api, body, idemKey, zDate, zOptText } from "@/lib/api";
import { tx } from "@/lib/db";
import { receiveGoods } from "@/lib/services/purchasing";
export const POST = api<{ id: string }>(async (ctx, req, { id }) => {
  const b = await body(req, z.object({ received_on: zDate, delivery_note: zOptText, notes: zOptText,
    lines: z.array(z.object({ po_line_id: z.string().uuid(), qty_received: z.coerce.number().min(0), qty_rejected: z.coerce.number().min(0).optional() })).min(1) }));
  return tx((c) => receiveGoods(c, ctx, id, idemKey(req), b));
}, { module: "purchasing" });
