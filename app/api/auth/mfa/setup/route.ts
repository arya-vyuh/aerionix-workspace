import { z } from "zod";
import { api, audit, body } from "@/lib/api";
import { one } from "@/lib/db";
import { decrypt, encrypt, newTotpSecret, verifyTotp } from "@/lib/crypto";
import { ApiError } from "@/lib/ctx";

/** Start MFA enrolment: store a new (not yet enabled) secret and return it for the authenticator app. */
export const GET = api(async (ctx) => {
  if (ctx.user.mfaEnabled) throw new ApiError(409, "MFA is already on.");
  const secret = newTotpSecret();
  await one(`update users set mfa_secret=$2 where id=$1`, [ctx.user.id, encrypt(secret)]);
  const label = encodeURIComponent(`${ctx.company.brand_name}:${ctx.user.email}`);
  return { secret, otpauth: `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(ctx.company.brand_name)}` };
});

export const POST = api(async (ctx, req) => {
  const { code } = await body(req, z.object({ code: z.string().regex(/^\d{6}$/) }));
  const u = await one(`select mfa_secret from users where id=$1`, [ctx.user.id]);
  if (!u?.mfa_secret || !verifyTotp(decrypt(u.mfa_secret)!, code)) throw new ApiError(422, "Code didn't match.", { code: "Code didn't match" });
  await one(`update users set mfa_enabled=true where id=$1`, [ctx.user.id]);
  await one(`update sessions set mfa_passed=true where id=$1`, [ctx.sessionId]);
  await audit(undefined as any, ctx, "user", ctx.user.id, "mfa.enabled");
  return { ok: true };
});

export const DELETE = api(async (ctx, req) => {
  const { code } = await body(req, z.object({ code: z.string().regex(/^\d{6}$/) }));
  const u = await one(`select mfa_secret from users where id=$1`, [ctx.user.id]);
  if (!u?.mfa_secret || !verifyTotp(decrypt(u.mfa_secret)!, code)) throw new ApiError(422, "Code didn't match.", { code: "Code didn't match" });
  await one(`update users set mfa_enabled=false, mfa_secret=null where id=$1`, [ctx.user.id]);
  await audit(undefined as any, ctx, "user", ctx.user.id, "mfa.disabled");
  return { ok: true };
});
