import { z } from "zod";
import { api, audit, body, notFound } from "@/lib/api";
import { one } from "@/lib/db";
import { requirePerm } from "@/lib/ctx";
/** Record or update what a vendor supplies: their SKU, MOQ, lead time and last price. */
export const POST = api<{ id: string }>(async (ctx, req, { id }) => {
  requirePerm(ctx, "purchasing.buy");
  const b = await body(req, z.object({ part_id: z.string().uuid(), vendor_sku: z.string().max(60).nullable().optional(), moq: z.coerce.number().min(0).nullable().optional(),
    lead_time_days: z.coerce.number().int().min(0).max(730).nullable().optional(), last_unit_price: z.coerce.number().min(0).nullable().optional() }));
  const v = await one(`select id from vendors where id=$1 and company_id=$2`, [id, ctx.company.id]).catch(() => null);
  const p = await one(`select id from parts where id=$1 and company_id=$2`, [b.part_id, ctx.company.id]).catch(() => null);
  if (!v) throw notFound("Vendor"); if (!p) throw notFound("Part");
  await one(`insert into vendor_parts(vendor_id, part_id, vendor_sku, moq, lead_time_days, last_unit_price) values ($1,$2,$3,$4,$5,$6)
             on conflict (vendor_id, part_id) do update set vendor_sku=excluded.vendor_sku, moq=excluded.moq, lead_time_days=excluded.lead_time_days, last_unit_price=coalesce(excluded.last_unit_price, vendor_parts.last_unit_price) returning vendor_id`,
    [id, b.part_id, b.vendor_sku ?? null, b.moq ?? null, b.lead_time_days ?? null, b.last_unit_price ?? null]);
  await audit(undefined as any, ctx, "vendor", id, "vendor_part", b);
  return { ok: true };
}, { module: "purchasing" });
