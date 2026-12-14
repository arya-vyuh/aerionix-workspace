import { z } from "zod";
import { api, body } from "@/lib/api";
import { q } from "@/lib/db";
const S = z.object({ path: z.string().startsWith("/").max(300), label: z.string().max(80).optional() });
export const POST = api(async (ctx, req) => { const b = await body(req, S);
  await q(`insert into pins(user_id, path, label, position) values ($1,$2,$3,(select coalesce(max(position),0)+1 from pins where user_id=$1)) on conflict do nothing`, [ctx.user.id, b.path, b.label ?? b.path]); return { ok: true }; });
export const DELETE = api(async (ctx, req) => { const b = await body(req, S); await q(`delete from pins where user_id=$1 and path=$2`, [ctx.user.id, b.path]); return { ok: true }; });
