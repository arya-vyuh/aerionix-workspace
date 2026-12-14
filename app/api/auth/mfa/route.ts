import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { audit, body, checkOrigin, errorResponse } from "@/lib/api";
import { one } from "@/lib/db";
import { decrypt, sha256, verifyTotp } from "@/lib/crypto";
import { ApiError, SESSION_COOKIE } from "@/lib/ctx";
import { rateLimit } from "@/lib/session";

/** Second step of login: verify TOTP code for a session with MFA pending. */
export async function POST(req: NextRequest) {
  try {
    checkOrigin(req);
    const { code } = await body(req, z.object({ code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code") }));
    const t = req.cookies.get(SESSION_COOKIE)?.value;
    if (!t) throw new ApiError(401, "Sign in first.");
    const s = await one(`select s.id, s.user_id, s.company_id, u.mfa_secret from sessions s join users u on u.id=s.user_id
                         where token_hash=$1 and revoked_at is null and expires_at > now()`, [sha256(t)]);
    if (!s) throw new ApiError(401, "Sign in first.");
    if (!rateLimit(`mfa:${s.id}`, 6)) throw new ApiError(429, "Too many attempts.");
    if (!verifyTotp(decrypt(s.mfa_secret)!, code)) throw new ApiError(401, "That code didn't match. Check your authenticator app's time and try again.");
    await one(`update sessions set mfa_passed=true where id=$1`, [s.id]);
    await audit(undefined as any, null, "auth", s.user_id, "mfa.passed", null, s.company_id);
    return NextResponse.json({ ok: true });
  } catch (e) { return errorResponse(e); }
}
