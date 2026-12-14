import { z } from "zod";
import { api, body, zOptText } from "@/lib/api";
import { tx } from "@/lib/db";
import { selectQuote } from "@/lib/services/purchasing";
export const POST = api<{ id: string }>(async (ctx, req, { id }) => {
  const b = await body(req, z.object({ quote_id: z.string().uuid(), comment: zOptText }));
  return tx((c) => selectQuote(c, ctx, id, b.quote_id, b.comment));
}, { module: "purchasing" });
