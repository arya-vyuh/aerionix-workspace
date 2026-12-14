import { NextResponse } from "next/server";
import { one } from "./db";
import { randomToken, sha256 } from "./crypto";
import { SESSION_COOKIE } from "./ctx";

const hits = new Map<string, { n: number; t: number }>();
/** Simple in-process limiter for login attempts (use a shared store when running several instances). */
export function rateLimit(key: string, max = 10, windowMs = 10 * 60_000) {
  const now = Date.now();
  const h = hits.get(key);
  if (!h || now - h.t > windowMs) { hits.set(key, { n: 1, t: now }); return true; }
  h.n++;
  return h.n <= max;
}
/** Failed-attempt limiter: blocked() checks, fail() records a failure, clear() resets after success. */
export const failures = {
  blocked(key: string, max = 10, windowMs = 10 * 60_000) { const h = hits.get(key); return !!h && Date.now() - h.t <= windowMs && h.n >= max; },
  fail(key: string, windowMs = 10 * 60_000) { const now = Date.now(); const h = hits.get(key); if (!h || now - h.t > windowMs) hits.set(key, { n: 1, t: now }); else h.n++; },
  clear(key: string) { hits.delete(key); },
};

export async function startSession(res: NextResponse, userId: string, companyId: string, mfaPassed: boolean, ip: string | null, ua: string | null) {
  const token = randomToken();
  const ttl = Number(process.env.SESSION_TTL_HOURS ?? 12);
  await one(`insert into sessions(token_hash, user_id, company_id, mfa_passed, expires_at, ip, user_agent)
             values ($1,$2,$3,$4, now() + make_interval(hours => $5::int), $6, $7)`, [sha256(token), userId, companyId, mfaPassed, ttl, ip, ua]);
  res.cookies.set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" && !process.env.INSECURE_COOKIES, path: "/", maxAge: ttl * 3600 });
  return token;
}
