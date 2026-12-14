import { z } from "zod";
import { api, body, idemKey, zDate, zOptText } from "@/lib/api";
import { tx } from "@/lib/db";
import { receivePayment } from "@/lib/services/finance";
export const POST = api<{ id: string }>(async (ctx, req, { id }) => {
  const b = await body(req, z.object({ amount: z.coerce.number().positive(), received_on: zDate, method: zOptText, reference: zOptText }));
  return tx((c) => receivePayment(c, ctx, idemKey(req), id, b));
}, { module: "finance" });
