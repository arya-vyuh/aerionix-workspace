import { z } from "zod";
import { api, body, idemKey, zOptId, zOptText } from "@/lib/api";
import { tx } from "@/lib/db";
import { moveStock } from "@/lib/services/purchasing";
export const POST = api(async (ctx, req) => {
  const b = await body(req, z.object({ part_id: z.string().uuid(), qty: z.coerce.number().refine((x) => x !== 0, "Enter a quantity"), kind: z.enum(["issue", "return", "adjustment"]), project_id: zOptId, note: zOptText }));
  return tx((c) => moveStock(c, ctx, idemKey(req), b));
}, { module: "purchasing" });
