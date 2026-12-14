import { z } from "zod";
import { api, audit, body } from "@/lib/api";
import { one, q } from "@/lib/db";
import { ApiError } from "@/lib/ctx";
import { requireAdmin } from "@/lib/admin";
import { MODULES } from "@/lib/catalog";
/** Enable/disable a module. Records and audit history are never deleted; access is restored on re-enable. */
export const POST = api(async (ctx, req) => {
  requireAdmin(ctx);
  const b = await body(req, z.object({ module: z.enum(MODULES.map((m) => m.key) as [string, ...string[]]), enabled: z.boolean() }));
  const mod = MODULES.find((m) => m.key === b.module)!;
  const state = new Map((await q(`select module, enabled from company_modules where company_id=$1`, [ctx.company.id])).map((r) => [r.module, r.enabled]));
  if (b.enabled) {
    const off = mod.dependsOn.filter((d) => state.get(d) === false);
    if (off.length) throw new ApiError(409, `${mod.name} needs ${off.map((d) => MODULES.find((m) => m.key === d)!.name).join(" and ")} to be enabled first.`);
  }
  const alsoUnavailable = b.enabled ? [] : MODULES.filter((m) => m.dependsOn.includes(mod.key) && state.get(m.key) !== false).map((m) => m.name);
  await one(`insert into company_modules(company_id, module, enabled, updated_by) values ($1,$2,$3,$4) on conflict (company_id, module) do update set enabled=excluded.enabled, updated_at=now(), updated_by=excluded.updated_by`,
    [ctx.company.id, b.module, b.enabled, ctx.user.id]);
  await audit(undefined as any, ctx, "module", b.module, b.enabled ? "enable" : "disable");
  return { ok: true, alsoUnavailable };
});
