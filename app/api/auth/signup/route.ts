import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { body, checkOrigin, errorResponse } from "@/lib/api";
import { one, tx } from "@/lib/db";
import { ApiError } from "@/lib/ctx";
import { createCompany } from "@/lib/company";
import { startSession } from "@/lib/session";

/** First-run: create a company workspace and its Super Admin. Open only when no live company exists or ALLOW_SIGNUP=1. */
export async function POST(req: NextRequest) {
  try {
    checkOrigin(req);
    const live = await one(`select count(*)::int n from companies where not is_demo`);
    if (live.n > 0 && process.env.ALLOW_SIGNUP !== "1") throw new ApiError(403, "Sign-up is closed. Ask your administrator for an invitation.");
    const b = await body(req, z.object({
      brandName: z.string().min(2).max(80), legalName: z.string().min(2).max(160),
      name: z.string().min(2).max(120), email: z.string().email(), password: z.string().min(10, "Use at least 10 characters"),
    }));
    const slug = b.brandName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "-" + Math.random().toString(36).slice(2, 6);
    const r = await tx((c) => createCompany(c, { brandName: b.brandName, legalName: b.legalName, slug, admin: { name: b.name, email: b.email, password: b.password } }));
    const res = NextResponse.json({ ok: true, companyId: r.company.id });
    await startSession(res, r.adminId, r.company.id, true, null, req.headers.get("user-agent"));
    return res;
  } catch (e) { return errorResponse(e); }
}
