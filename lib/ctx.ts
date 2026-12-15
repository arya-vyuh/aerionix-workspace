import { cookies, headers } from "next/headers";
import { one, q } from "./db";
import { sha256 } from "./crypto";
import { ModuleKey, MODULES, PERMISSION_MODULE } from "./catalog";

export const SESSION_COOKIE = "aw_session";

export class ApiError extends Error {
  constructor(public status: number, message: string, public fields?: Record<string, string>) { super(message); }
}

export type Grant = { scope: "company" | "department" | "project" | "team" | "self"; id: string | null; roleKey: string };

export type Ctx = {
  sessionId: string;
  user: { id: string; name: string; email: string; theme: string; palette: string | null; mfaEnabled: boolean };
  company: {
    id: string; brand_name: string; legal_name: string; legal_address: string | null; gstin: string | null;
    brand_color: string; default_palette: string; currency: string; date_format: string; timezone: string; attendance_location_mode: string;
    setup_completed_at: string | null; is_demo: boolean;
  };
  employee: { id: string; department_id: string | null; manager_id: string | null; name: string } | null;
  modules: Set<ModuleKey>;
  grants: Map<string, Grant[]>;
  roleKeys: string[];
  teamEmployeeIds: string[]; // all direct + indirect reports
  teamUserIds: string[];
  projectIds: string[]; // projects user owns or is a member of
  ip: string | null;
};

const SESSION_TTL_H = () => Number(process.env.SESSION_TTL_HOURS ?? 12);

export async function loadCtxFromToken(token: string | undefined, opts: { allowMfaPending?: boolean } = {}): Promise<Ctx | null> {
  if (!token) return null;
  const s = await one(
    `update sessions set last_seen_at = now(), expires_at = greatest(expires_at, now() + make_interval(hours => $2::int))
       where token_hash = $1 and revoked_at is null and expires_at > now()
     returning id, user_id, company_id, mfa_passed`, [sha256(token), SESSION_TTL_H()]);
  if (!s) return null;
  const u = await one(`select id, name, email, theme, palette, mfa_enabled, status from users where id = $1`, [s.user_id]);
  if (!u || u.status !== "active") return null;
  if (u.mfa_enabled && !s.mfa_passed && !opts.allowMfaPending) return null;
  return buildCtx(s.id, u, s.company_id);
}

export async function buildCtx(sessionId: string, u: any, companyId: string): Promise<Ctx> {
  const [company, employee, mods, grants, projects] = await Promise.all([
    one(`select id, brand_name, legal_name, legal_address, gstin, brand_color, default_palette, currency, date_format, timezone,
                attendance_location_mode, setup_completed_at, is_demo from companies where id = $1`, [companyId]),
    one(`select id, department_id, manager_id, name from employees where user_id = $1 and company_id = $2`, [u.id, companyId]),
    q(`select module, enabled from company_modules where company_id = $1`, [companyId]),
    q(`select r.key, r.permissions, ur.scope_type, ur.scope_id from user_roles ur join roles r on r.id = ur.role_id
        where ur.user_id = $1 and ur.company_id = $2`, [u.id, companyId]),
    q(`select id from projects where company_id = $2 and (owner_id = $1 or id in (select project_id from project_members where user_id = $1))`, [u.id, companyId]),
  ]);
  const disabled = new Set(mods.filter((m) => !m.enabled).map((m) => m.module));
  const modules = new Set<ModuleKey>(MODULES.map((m) => m.key).filter((k) => !disabled.has(k)));
  // module dependencies
  for (const m of MODULES) if (m.dependsOn.some((d) => !modules.has(d))) modules.delete(m.key);

  const map = new Map<string, Grant[]>();
  for (const g of grants) {
    for (const p of g.permissions as string[]) {
      const mod = PERMISSION_MODULE[p];
      if (mod && !modules.has(mod)) continue;
      const list = map.get(p) ?? [];
      list.push({ scope: g.scope_type, id: g.scope_id, roleKey: g.key });
      map.set(p, list);
    }
  }
  let teamEmployeeIds: string[] = [], teamUserIds: string[] = [];
  if (employee) {
    const team = await q(`with recursive t as (select id, user_id from employees where manager_id = $1
                           union select e.id, e.user_id from employees e join t on e.manager_id = t.id)
                         select id, user_id from t`, [employee.id]);
    teamEmployeeIds = team.map((r) => r.id);
    teamUserIds = team.map((r) => r.user_id).filter(Boolean);
  }
  const h = await headers().catch(() => null);
  return {
    sessionId, company: company as any, employee: employee as any, modules, grants: map,
    roleKeys: [...new Set(grants.map((g) => g.key))],
    user: { id: u.id, name: u.name, email: u.email, theme: u.theme, palette: u.palette ?? null, mfaEnabled: u.mfa_enabled },
    teamEmployeeIds, teamUserIds, projectIds: projects.map((p) => p.id),
    ip: h?.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
  };
}

export async function getCtx(): Promise<Ctx | null> {
  const jar = await cookies();
  return loadCtxFromToken(jar.get(SESSION_COOKIE)?.value);
}

// ---------- permission helpers ----------
export function can(ctx: Ctx, perm: string): boolean {
  return (ctx.grants.get(perm)?.length ?? 0) > 0;
}
export function canCompany(ctx: Ctx, perm: string): boolean {
  return !!ctx.grants.get(perm)?.some((g) => g.scope === "company");
}
export function hasRole(ctx: Ctx, key: string) { return ctx.roleKeys.includes(key); }
export const isAdmin = (ctx: Ctx) => hasRole(ctx, "super_admin");

export type Scope = { all: boolean; departments: string[]; projects: string[]; team: boolean; self: boolean };
export function scopeOf(ctx: Ctx, perm: string): Scope {
  const s: Scope = { all: false, departments: [], projects: [], team: false, self: false };
  for (const g of ctx.grants.get(perm) ?? []) {
    if (g.scope === "company") s.all = true;
    else if (g.scope === "department" && g.id) s.departments.push(g.id);
    else if (g.scope === "project" && g.id) s.projects.push(g.id);
    else if (g.scope === "team") s.team = true;
    else if (g.scope === "self") s.self = true;
  }
  return s;
}

export function requirePerm(ctx: Ctx, perm: string) {
  if (!can(ctx, perm)) throw new ApiError(403, `You don't have permission for this action (${perm}).`);
}
export function moduleOn(ctx: Ctx, mod: ModuleKey) { return ctx.modules.has(mod); }
export function requireModule(ctx: Ctx, mod: ModuleKey) {
  if (!ctx.modules.has(mod)) throw new ApiError(403, `The ${MODULES.find((m) => m.key === mod)?.name ?? mod} module is disabled for this company.`);
}

/**
 * Can the user see this employee's record within a permission's scope?
 * self -> own; team -> reports; department -> same dept; company -> all.
 */
export function employeeInScope(ctx: Ctx, perm: string, emp: { id: string; department_id: string | null }) {
  const s = scopeOf(ctx, perm);
  if (s.all) return true;
  if (ctx.employee?.id === emp.id && (s.self || s.team || s.departments.length)) return true;
  if (s.team && ctx.teamEmployeeIds.includes(emp.id)) return true;
  if (emp.department_id && s.departments.includes(emp.department_id)) return true;
  return false;
}

/** SQL fragment restricting an employees alias to the scope of a permission. */
export function employeeScopeSql(ctx: Ctx, perm: string, alias: string, params: unknown[]): string {
  const s = scopeOf(ctx, perm);
  if (s.all) return "true";
  const parts: string[] = [];
  if (ctx.employee) { params.push(ctx.employee.id); parts.push(`${alias}.id = $${params.length}`); }
  if (s.team && ctx.teamEmployeeIds.length) { params.push(ctx.teamEmployeeIds); parts.push(`${alias}.id = any($${params.length}::uuid[])`); }
  if (s.departments.length) { params.push(s.departments); parts.push(`${alias}.department_id = any($${params.length}::uuid[])`); }
  return parts.length ? `(${parts.join(" or ")})` : "false";
}

/** Projects visible to the user: company scope, department scope, explicit project grants, or membership. */
export function projectScopeSql(ctx: Ctx, alias: string, params: unknown[]): string {
  const s = scopeOf(ctx, "projects.read");
  if (!can(ctx, "projects.read")) return "false";
  if (s.all) return "true";
  const parts: string[] = [];
  const ids = [...new Set([...ctx.projectIds, ...s.projects])];
  if (ids.length) { params.push(ids); parts.push(`${alias}.id = any($${params.length}::uuid[])`); }
  if (s.departments.length) { params.push(s.departments); parts.push(`${alias}.department_id = any($${params.length}::uuid[])`); }
  return parts.length ? `(${parts.join(" or ")})` : "false";
}

export function canManageProject(ctx: Ctx, p: { id: string; owner_id: string | null; department_id: string | null }) {
  if (p.owner_id === ctx.user.id) return true;
  const s = scopeOf(ctx, "projects.manage");
  return s.all || (!!p.department_id && s.departments.includes(p.department_id)) || s.projects.includes(p.id);
}
export function canSeeProject(ctx: Ctx, p: { id: string; owner_id: string | null; department_id: string | null }) {
  if (!can(ctx, "projects.read")) return false;
  if (ctx.projectIds.includes(p.id) || p.owner_id === ctx.user.id) return true;
  const s = scopeOf(ctx, "projects.read");
  return s.all || (!!p.department_id && s.departments.includes(p.department_id)) || s.projects.includes(p.id) || canManageProject(ctx, p);
}
