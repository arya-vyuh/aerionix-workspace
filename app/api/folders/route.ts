import { z } from "zod";
import { api, audit, body } from "@/lib/api";
import { one } from "@/lib/db";
import { ApiError, isAdmin, scopeOf } from "@/lib/ctx";
export const POST = api(async (ctx, req) => {
  const b = await body(req, z.object({ name: z.string().min(1).max(120), kind: z.enum(["company", "department", "personal"]), department_id: z.string().uuid().nullable().optional() }));
  if (b.kind !== "personal" && !(isAdmin(ctx) || scopeOf(ctx, "documents.manage").all)) throw new ApiError(403, "Only document managers can create shared folders.");
  if (b.department_id) { const d = await one(`select 1 from departments where id=$1 and company_id=$2`, [b.department_id, ctx.company.id]); if (!d) throw new ApiError(422, "Unknown department"); }
  const f = await one(`insert into folders(company_id, name, kind, department_id, owner_id) values ($1,$2,$3,$4,$5) returning id`, [ctx.company.id, b.name, b.kind, b.department_id ?? null, ctx.user.id]);
  await audit(undefined as any, ctx, "folder", f.id, "create", b);
  return { id: f.id };
}, { module: "documents" });
