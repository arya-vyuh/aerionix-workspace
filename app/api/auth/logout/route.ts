import { NextRequest, NextResponse } from "next/server";
import { one } from "@/lib/db";
import { sha256 } from "@/lib/crypto";
import { SESSION_COOKIE } from "@/lib/ctx";

export async function POST(req: NextRequest) {
  const t = req.cookies.get(SESSION_COOKIE)?.value;
  if (t) await one(`update sessions set revoked_at=now() where token_hash=$1`, [sha256(t)]);
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
