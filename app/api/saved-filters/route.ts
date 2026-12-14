import { z } from "zod";
import { api, body } from "@/lib/api";
import { q } from "@/lib/db";
export const POST = api(async (ctx, req) => { const b = await body(req, z.object({ resource: z.string().max(60), name: z.string().min(1).max(60), query: z.string().max(500) }));
  await q(`insert into saved_filters(company_id,user_id,resource,name,query) values ($1,$2,$3,$4,$5)`, [ctx.company.id, ctx.user.id, b.resource, b.name, b.query]); return { ok: true }; });
export const DELETE = api(async (ctx, req) => { await q(`delete from saved_filters where id=$1 and user_id=$2`, [req.nextUrl.searchParams.get("id"), ctx.user.id]); return { ok: true }; });
