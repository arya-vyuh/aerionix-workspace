import { z } from "zod";
import { api, audit, body } from "@/lib/api";
import { one } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";
import { MODULES } from "@/lib/catalog";
/** Enable/disable a module. Records and audit history are never deleted; access is restored on re-enable. */
export const POST = api(async (ctx, req) => {
  requireAdmin(ctx);
  const b = await body(req, z.object({ module: z.enum(MODULES.map((m) => m.key) as [string, ...string[]]), enabled: z.boolean() }));
  await one(`insert into company_modules(company_id, module, enabled, updated_by) values ($1,$2,$3,$4) on conflict (company_id, module) do update set enabled=excluded.enabled, updated_at=now(), updated_by=excluded.updated_by`,
    [ctx.company.id, b.module, b.enabled, ctx.user.id]);
  await audit(undefined as any, ctx, "module", b.module, b.enabled ? "enable" : "disable");
  return { ok: true };
});
