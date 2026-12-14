import { z } from "zod";
import { api, body, idemKey, idempotent } from "@/lib/api";
import { tx } from "@/lib/db";
import { attendanceAction } from "@/lib/services/people";
export const POST = api(async (ctx, req) => {
  const b = await body(req, z.object({ action: z.enum(["check_in", "check_out", "break_start", "break_end"]), location: z.object({ lat: z.number(), lng: z.number(), accuracy: z.number().optional() }).nullable().optional() }));
  return tx((c) => idempotent(c, ctx, "attendance", idemKey(req), () => attendanceAction(c, ctx, b.action, b.location ?? null)));
}, { module: "attendance" });
