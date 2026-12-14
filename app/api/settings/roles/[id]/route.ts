import { z } from "zod";
import { api, audit, body, notFound } from "@/lib/api";
import { one } from "@/lib/db";
import { ApiError } from "@/lib/ctx";
import { requireAdmin } from "@/lib/admin";
import { ALL_PERMISSIONS } from "@/lib/catalog";
export const PATCH = api<{ id: string }>(async (ctx, req, { id }) => {
  requireAdmin(ctx, "roles.manage");
  const r = await one(`select * from roles where id=$1 and company_id=$2`, [id, ctx.company.id]);
  if (!r) throw notFound("Role");
  const b = await body(req, z.object({ name: z.string().min(2).optional(), description: z.string().nullable().optional(), permissions: z.array(z.enum(ALL_PERMISSIONS as [string, ...string[]])).optional(), approval_limit: z.coerce.number().min(0).nullable().optional() }));
  if (r.key === "super_admin" && b.permissions) throw new ApiError(409, "Super Admin always has every permission.");
  await one(`update roles set name=coalesce($2,name), description=coalesce($3,description), permissions=coalesce($4,permissions), approval_limit=case when $6 then $5 else approval_limit end where id=$1`,
    [id, b.name ?? null, b.description ?? null, b.permissions ?? null, b.approval_limit ?? null, b.approval_limit !== undefined]);
  await audit(undefined as any, ctx, "role", id, "update", { before: { permissions: r.permissions, approval_limit: r.approval_limit }, after: b });
  return { ok: true };
});
