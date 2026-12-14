import { z } from "zod";
import { api, audit, body } from "@/lib/api";
import { one } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";
import { ALL_PERMISSIONS } from "@/lib/catalog";
export const POST = api(async (ctx, req) => {
  requireAdmin(ctx, "roles.manage");
  const b = await body(req, z.object({ name: z.string().min(2).max(60), description: z.string().max(300).nullable().optional(), permissions: z.array(z.enum(ALL_PERMISSIONS as [string, ...string[]])).default([]), approval_limit: z.coerce.number().min(0).nullable().optional() }));
  const key = b.name.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 40);
  const r = await one(`insert into roles(company_id, key, name, description, permissions, approval_limit) values ($1,$2,$3,$4,$5,$6) returning id`, [ctx.company.id, key, b.name, b.description ?? null, b.permissions, b.approval_limit ?? null]);
  await audit(undefined as any, ctx, "role", r.id, "create", b);
  return { id: r.id };
});
