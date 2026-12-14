import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { body, checkOrigin, errorResponse, audit } from "@/lib/api";
import { one } from "@/lib/db";
import { verifyPassword } from "@/lib/crypto";
import { ApiError } from "@/lib/ctx";
import { failures, startSession } from "@/lib/session";

export async function POST(req: NextRequest) {
  try {
    checkOrigin(req);
    const { email, password } = await body(req, z.object({ email: z.string().email(), password: z.string().min(1) }));
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? null;
    const rk = `login:${email.toLowerCase()}:${ip}`;
    if (failures.blocked(rk)) throw new ApiError(429, "Too many failed attempts. Wait 10 minutes and try again.");
    const u = await one(`select id, company_id, password_hash, mfa_enabled, status from users where email = lower($1)`, [email]);
    if (!u || u.status !== "active" || !(await verifyPassword(password, u.password_hash))) {
      await audit(undefined as any, null, "auth", u?.id ?? null, "login.failed", { email }, u?.company_id).catch(() => {});
      failures.fail(rk);
      throw new ApiError(401, "Email or password is incorrect.");
    }
    failures.clear(rk);
    const res = NextResponse.json({ ok: true, mfaRequired: !!u.mfa_enabled });
    await startSession(res, u.id, u.company_id, !u.mfa_enabled, ip, req.headers.get("user-agent"));
    await one(`update users set last_login_at=now() where id=$1`, [u.id]);
    await audit(undefined as any, null, "auth", u.id, "login", { mfa_pending: u.mfa_enabled }, u.company_id);
    return res;
  } catch (e) { return errorResponse(e); }
}
