import { z } from "zod";
import { api, body } from "@/lib/api";
import { q } from "@/lib/db";
export const GET = api(async (ctx) => ({ notifications: await q(`select * from notifications where user_id=$1 order by created_at desc limit 40`, [ctx.user.id]) }));
export const POST = api(async (ctx, req) => {
  const b = await body(req, z.object({ id: z.string().uuid().optional(), all: z.boolean().optional() }));
  if (b.all) await q(`update notifications set read_at=now() where user_id=$1 and read_at is null`, [ctx.user.id]);
  else if (b.id) await q(`update notifications set read_at=now() where id=$1 and user_id=$2`, [b.id, ctx.user.id]);
  return { ok: true };
});
