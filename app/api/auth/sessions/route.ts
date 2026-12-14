import { api, audit } from "@/lib/api";
import { q } from "@/lib/db";

export const GET = api(async (ctx) => ({
  sessions: await q(`select id, created_at, last_seen_at, expires_at, ip, user_agent, id = $2 as current from sessions
                     where user_id=$1 and revoked_at is null and expires_at > now() order by last_seen_at desc`, [ctx.user.id, ctx.sessionId]),
}));

/** Revoke one of my sessions (?id=) or all others (?all=1). */
export const DELETE = api(async (ctx, req) => {
  const id = req.nextUrl.searchParams.get("id");
  if (id) await q(`update sessions set revoked_at=now() where id=$1 and user_id=$2`, [id, ctx.user.id]);
  else await q(`update sessions set revoked_at=now() where user_id=$1 and id<>$2 and revoked_at is null`, [ctx.user.id, ctx.sessionId]);
  await audit(undefined as any, ctx, "session", id, "revoke");
  return { ok: true };
});
