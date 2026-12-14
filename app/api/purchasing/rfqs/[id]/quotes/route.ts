import { z } from "zod";
import { api, body, zOptDate, zOptText } from "@/lib/api";
import { tx } from "@/lib/db";
import { upsertQuote } from "@/lib/services/purchasing";
const n = z.coerce.number().min(0);
export const POST = api<{ id: string }>(async (ctx, req, { id }) => {
  const b = await body(req, z.object({
    vendor_id: z.string().uuid(), unit_price: z.coerce.number().positive(), qty: z.coerce.number().positive().nullable().optional(),
    freight: n.nullable().optional(), packaging: n.nullable().optional(), duties: n.nullable().optional(), tooling_cost: n.nullable().optional(), sample_cost: n.nullable().optional(),
    other_one_time: n.nullable().optional(), gst_rate: n.max(40).nullable().optional(), lead_time_days: z.coerce.number().int().min(0).nullable().optional(),
    monthly_capacity: z.coerce.number().int().min(1).nullable().optional(), moq: n.nullable().optional(), valid_until: zOptDate, payment_terms: zOptText, exclusions: zOptText, notes: zOptText,
  }));
  const clean = Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v === null ? undefined : v])) as any;
  const r = await tx((c) => upsertQuote(c, ctx, id, { ...clean, valid_until: b.valid_until ?? null }));
  return { id: r.id };
}, { module: "purchasing" });
