import { z } from "zod";
import { api, body, idemKey, zDate, zOptDate } from "@/lib/api";
import { tx } from "@/lib/db";
import { recordBill } from "@/lib/services/finance";
export const POST = api(async (ctx, req) => {
  const b = await body(req, z.object({ po_id: z.string().uuid(), bill_number: z.string().min(1).max(60), bill_date: zDate, due_date: zOptDate, tax: z.coerce.number().min(0).nullable().optional(),
    lines: z.array(z.object({ po_line_id: z.string().uuid(), qty: z.coerce.number().min(0), unit_price: z.coerce.number().min(0).nullable().optional() })).min(1) }));
  return tx((c) => recordBill(c, ctx, idemKey(req), b));
}, { module: "finance" });
