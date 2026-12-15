import { z } from "zod";
import { api, audit, body, zOptText } from "@/lib/api";
import { one } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";
export const PATCH = api(async (ctx, req) => {
  requireAdmin(ctx);
  const b = await body(req, z.object({
    brand_name: z.string().min(2).max(80).optional(), legal_name: z.string().min(2).max(160).optional(), legal_address: zOptText, gstin: zOptText, pan: zOptText,
    brand_color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a hex colour like #4f46e5").optional(), currency: z.string().length(3).optional(),
    date_format: z.enum(["DD/MM/YYYY"]).optional(), timezone: z.string().optional(), attendance_location_mode: z.enum(["off", "optional", "required"]).optional(),
    default_palette: z.enum(["aerionix", "graphite", "midnight", "contrast"]).optional(),
    setup_step: z.number().int().min(0).max(10).optional(), setup_complete: z.boolean().optional(),
  }));
  const { setup_complete, ...rest } = b;
  const keys = Object.keys(rest).filter((k) => (rest as any)[k] !== undefined);
  const before = await one(`select * from companies where id=$1`, [ctx.company.id]);
  if (keys.length) await one(`update companies set ${keys.map((k, i) => `${k}=$${i + 2}`).join(",")} where id=$1`, [ctx.company.id, ...keys.map((k) => (rest as any)[k])]);
  if (setup_complete) await one(`update companies set setup_completed_at=coalesce(setup_completed_at, now()) where id=$1`, [ctx.company.id]);
  await audit(undefined as any, ctx, "company", ctx.company.id, "update", Object.fromEntries(keys.map((k) => [k, { from: before[k], to: (rest as any)[k] }])));
  return { ok: true };
});
