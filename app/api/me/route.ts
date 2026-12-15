import { z } from "zod";
import { api, audit, body } from "@/lib/api";
import { one } from "@/lib/db";

/** Update my preferences and permitted personal details (not job, salary or bank fields). */
export const PATCH = api(async (ctx, req) => {
  const b = await body(req, z.object({
    theme: z.enum(["light", "dark", "system"]).optional(),
    palette: z.enum(["aerionix", "graphite", "midnight", "contrast"]).nullable().optional(),
    personal_email: z.string().email().or(z.literal("")).nullable().optional(),
    personal_phone: z.string().max(40).nullable().optional(),
    address: z.string().max(500).nullable().optional(),
    emergency_contact: z.string().max(300).nullable().optional(),
    bio: z.string().max(2000).nullable().optional(),
    skills: z.array(z.string().max(60)).max(40).optional(),
  }).strict());
  if (b.theme) await one(`update users set theme=$2 where id=$1`, [ctx.user.id, b.theme]);
  if (b.palette !== undefined) await one(`update users set palette=$2 where id=$1`, [ctx.user.id, b.palette]);
  const { theme, palette, ...personal } = b;
  const keys = Object.keys(personal) as (keyof typeof personal)[];
  if (keys.length && ctx.employee) {
    const sets = keys.map((k, i) => `${k} = $${i + 2}`).join(", ");
    await one(`update employees set ${sets}, updated_at=now() where id=$1`, [ctx.employee.id, ...keys.map((k) => (personal[k] === "" ? null : personal[k]))]);
    await audit(undefined as any, ctx, "employee", ctx.employee.id, "self_update", { fields: keys });
  }
  return { ok: true };
});
