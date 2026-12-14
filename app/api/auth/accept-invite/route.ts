import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { audit, body, checkOrigin, errorResponse } from "@/lib/api";
import { one } from "@/lib/db";
import { hashPassword, sha256 } from "@/lib/crypto";
import { ApiError } from "@/lib/ctx";
import { startSession } from "@/lib/session";

export async function POST(req: NextRequest) {
  try {
    checkOrigin(req);
    const b = await body(req, z.object({ token: z.string().min(10), password: z.string().min(10, "Use at least 10 characters") }));
    const u = await one(`update users set password_hash=$2, status='active', invite_token_hash=null
                         where invite_token_hash=$1 and invite_expires_at > now() and status='invited' returning id, company_id`,
      [sha256(b.token), await hashPassword(b.password)]);
    if (!u) throw new ApiError(400, "This invitation link is invalid or has expired. Ask your admin for a new one.");
    await audit(undefined as any, null, "user", u.id, "invite.accepted", null, u.company_id);
    const res = NextResponse.json({ ok: true });
    await startSession(res, u.id, u.company_id, true, null, req.headers.get("user-agent"));
    return res;
  } catch (e) { return errorResponse(e); }
}
