import { z } from "zod";
import { api, body, zDate, zOptId } from "@/lib/api";
import { tx } from "@/lib/db";
import { requestCorrection } from "@/lib/services/people";
export const POST = api(async (ctx, req) => {
  const b = await body(req, z.object({ session_id: zOptId, work_date: zDate, check_in: z.string().min(10), check_out: z.string().min(10), reason: z.string().min(5).max(1000) }));
  // datetime-local values are IST wall-clock
  const ist = (s: string) => (/[zZ]|[+-]\d\d:\d\d$/.test(s) ? s : `${s.length === 16 ? s + ":00" : s}+05:30`);
  const r = await tx((c) => requestCorrection(c, ctx, { ...b, check_in: ist(b.check_in), check_out: ist(b.check_out) }));
  return { id: r.id };
}, { module: "attendance" });
