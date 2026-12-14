import { z } from "zod";
import { api, body, zOptDate, zOptText } from "@/lib/api";
import { tx } from "@/lib/db";
import { createRFQ } from "@/lib/services/purchasing";
export const POST = api<{ id: string }>(async (ctx, req, { id }) => {
  const b = await body(req, z.object({ vendor_ids: z.array(z.string().uuid()).min(1, "Pick at least one vendor"), due_date: zOptDate, delivery_location: zOptText, notes: zOptText }));
  const r = await tx((c) => createRFQ(c, ctx, id, b));
  return { id: r.id, number: r.number };
}, { module: "purchasing" });
