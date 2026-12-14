import { z } from "zod";
import { api, audit, body, notFound } from "@/lib/api";
import { one, q, tx } from "@/lib/db";
import { ApiError } from "@/lib/ctx";
import { requireAdmin } from "@/lib/admin";
/** Admin actions on a user: add_role, remove_role, disable, enable, revoke_sessions. */
export const POST = api<{ id: string }>(async (ctx, req, { id }) => {
  requireAdmin(ctx, "users.manage");
  const u = await one(`select * from users where id=$1 and company_id=$2`, [id, ctx.company.id]);
  if (!u) throw notFound("User");
  const b = await body(req, z.object({ action: z.enum(["add_role", "remove_role", "disable", "enable", "revoke_sessions"]), role_key: z.string().optional(), scope_type: z.enum(["company", "department", "project", "team", "self"]).optional(), scope_id: z.string().uuid().nullable().optional(), assignment_id: z.string().uuid().optional() }));
  return tx(async (c) => {
    if (b.action === "add_role") {
      const r = await one(`select id from roles where company_id=$1 and key=$2`, [ctx.company.id, b.role_key], c);
      if (!r) throw new ApiError(422, "Unknown role");
      if (b.scope_id) {
        const t = b.scope_type === "department" ? "departments" : b.scope_type === "project" ? "projects" : null;
        if (!t || !(await one(`select 1 from ${t} where id=$1 and company_id=$2`, [b.scope_id, ctx.company.id], c))) throw new ApiError(422, "Unknown scope");
      }
      await q(`insert into user_roles(company_id, user_id, role_id, scope_type, scope_id) values ($1,$2,$3,$4,$5) on conflict do nothing`, [ctx.company.id, id, r.id, b.scope_type ?? "company", b.scope_id ?? null], c);
    } else if (b.action === "remove_role") {
      if (id === ctx.user.id) { const sa = await one(`select 1 from user_roles ur join roles r on r.id=ur.role_id where ur.id=$1 and r.key='super_admin'`, [b.assignment_id], c); if (sa) throw new ApiError(409, "You can't remove your own Super Admin role."); }
      await q(`delete from user_roles where id=$1 and user_id=$2 and company_id=$3`, [b.assignment_id, id, ctx.company.id], c);
    } else if (b.action === "disable") {
      if (id === ctx.user.id) throw new ApiError(409, "You can't disable yourself.");
      await q(`update users set status='disabled' where id=$1`, [id], c);
      await q(`update sessions set revoked_at=now() where user_id=$1 and revoked_at is null`, [id], c);
    } else if (b.action === "enable") await q(`update users set status=case when password_hash is null then 'invited' else 'active' end where id=$1`, [id], c);
    else await q(`update sessions set revoked_at=now() where user_id=$1 and revoked_at is null`, [id], c);
    await audit(c, ctx, "user", id, b.action, b);
    return { ok: true };
  });
});
