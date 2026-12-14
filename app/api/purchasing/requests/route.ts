import { z } from "zod";
import { api, body, zOptDate, zOptId, zOptText } from "@/lib/api";
import { tx, q } from "@/lib/db";
import { createPR, prScopeSql } from "@/lib/services/purchasing";

export const GET = api(async (ctx, req) => {
  const params: unknown[] = [ctx.company.id];
  const where = prScopeSql(ctx, params);
  return { requests: await q(`select pr.*, p.code project_code from purchase_requests pr left join projects p on p.id=pr.project_id where pr.company_id=$1 and ${where} order by pr.created_at desc limit 200`, params) };
}, { module: "purchasing" });

const Line = z.object({ part_id: zOptId, description: z.string().min(2).max(300), qty: z.coerce.number().positive(), uom: z.string().max(20).optional(), est_unit_price: z.coerce.number().min(0).nullable().optional() });
export const POST = api(async (ctx, req) => {
  const b = await body(req, z.object({ title: z.string().min(3).max(200), project_id: zOptId, needed_by: zOptDate, justification: zOptText,
    lines: z.array(Line).min(1).optional(), part_id: zOptId, description: z.string().optional(), qty: z.coerce.number().positive().optional(), uom: z.string().optional(), est_unit_price: z.coerce.number().nullable().optional() }));
  // Simple form posts a single line inline
  const lines = b.lines ?? [{ part_id: b.part_id, description: b.description || b.title, qty: b.qty ?? 0, uom: b.uom, est_unit_price: b.est_unit_price }];
  const pr = await tx((c) => createPR(c, ctx, { ...b, lines: lines.map((l) => Line.parse(l)) }));
  return { id: pr.id, number: pr.number };
}, { module: "purchasing" });
