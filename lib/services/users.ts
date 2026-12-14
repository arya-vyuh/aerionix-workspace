import { PoolClient } from "pg";
import { ApiError, Ctx } from "../ctx";
import { one, q } from "../db";
import { audit } from "../api";
import { randomToken, sha256 } from "../crypto";
import { ensureBalances } from "./people";

export type InviteInput = { name: string; email: string; title?: string | null; department_id?: string | null; manager_email?: string | null; manager_id?: string | null; roles: string[]; start_date?: string | null; employee_id?: string | null };

/** Create an invited user + employee record + role assignments. Returns a one-time invite link. */
export async function inviteUser(c: PoolClient, ctx: Ctx, b: InviteInput) {
  b = { ...b };
  const exists = await one(`select id from users where email=lower($1)`, [b.email], c);
  if (exists) throw new ApiError(409, `${b.email} already has an account.`, { email: "Already exists" });
  const token = randomToken();
  const u = await one(`insert into users(company_id, email, name, status, invite_token_hash, invite_expires_at, is_demo) values ($1,lower($2),$3,'invited',$4, now() + interval '7 days', $5) returning id`,
    [ctx.company.id, b.email, b.name, sha256(token), ctx.company.is_demo], c);
  let managerId = b.manager_id ?? null;
  if (!managerId && b.manager_email) managerId = (await one(`select e.id from employees e join users u on u.id=e.user_id where u.email=lower($1) and e.company_id=$2`, [b.manager_email, ctx.company.id], c))?.id ?? null;
  if (b.employee_id) {
    // Give an existing employee record (e.g. a hired candidate) a sign-in instead of creating a second record.
    const ex = await one(`update employees set user_id=$3, work_email=coalesce(work_email, lower($4)) where id=$1 and company_id=$2 and user_id is null returning id, department_id`, [b.employee_id, ctx.company.id, u.id, b.email], c);
    if (!ex) throw new ApiError(409, "That employee already has a sign-in or doesn't exist.");
    b = { ...b, department_id: b.department_id ?? ex.department_id };
    return finishInvite(c, ctx, b, u.id, ex.id, token);
  }
  const seq = await one(`insert into sequences(company_id,name,value) values ($1,'employee',1) on conflict (company_id,name) do update set value=sequences.value+1 returning value`, [ctx.company.id], c);
  const emp = await one(`insert into employees(company_id, user_id, employee_code, name, work_email, title, department_id, manager_id, start_date, is_demo) values ($1,$2,$3,$4,lower($5),$6,$7,$8,$9,$10) returning id`,
    [ctx.company.id, u.id, `E${String(seq.value).padStart(4, "0")}`, b.name, b.email, b.title ?? null, b.department_id ?? null, managerId, b.start_date ?? null, ctx.company.is_demo], c);
  return finishInvite(c, ctx, b, u.id, emp.id, token);
}

async function finishInvite(c: PoolClient, ctx: Ctx, b: InviteInput, userId: string, employeeId: string, token: string) {
  const u = { id: userId }, emp = { id: employeeId };
  await ensureBalances(c, ctx.company.id, emp.id, new Date().getFullYear());
  const roleKeys = [...new Set(["employee", ...b.roles])];
  for (const k of roleKeys) {
    const r = await one(`select id, key from roles where company_id=$1 and key=$2`, [ctx.company.id, k], c);
    if (!r) throw new ApiError(422, `Unknown role "${k}".`);
    const scope = k === "employee" ? "self" : k === "dept_manager" && b.department_id ? "department" : "company";
    await q(`insert into user_roles(company_id, user_id, role_id, scope_type, scope_id) values ($1,$2,$3,$4,$5) on conflict do nothing`, [ctx.company.id, u.id, r.id, scope, scope === "department" ? b.department_id : null], c);
  }
  const link = `${process.env.APP_URL ?? ""}/invite/${token}`;
  await q(`insert into jobs(company_id, kind, payload) values ($1,'email.invite',$2)`, [ctx.company.id, JSON.stringify({ to: b.email, name: b.name, link, company: ctx.company.brand_name })], c);
  await audit(c, ctx, "user", u.id, "invite", { email: b.email, roles: roleKeys });
  return { id: u.id, employee_id: emp.id, invite_link: link };
}
