import { PoolClient } from "pg";
import { one, q } from "./db";
import { hashPassword } from "./crypto";
import { APPROVAL_KINDS, DEFAULT_POLICIES, MODULES, ROLE_TEMPLATES } from "./catalog";

export type NewCompany = {
  brandName: string; legalName: string; slug: string; isDemo?: boolean;
  admin: { name: string; email: string; password: string };
  legalAddress?: string; gstin?: string;
};

/** Create a tenant with role templates, modules, approval policies, leave types and root folders. */
export async function createCompany(c: PoolClient, input: NewCompany) {
  const co = await one(`insert into companies(slug, brand_name, legal_name, legal_address, gstin, is_demo) values ($1,$2,$3,$4,$5,$6) returning *`,
    [input.slug, input.brandName, input.legalName, input.legalAddress ?? null, input.gstin ?? null, !!input.isDemo], c);
  for (const m of MODULES) await q(`insert into company_modules(company_id, module, enabled) values ($1,$2,true)`, [co.id, m.key], c);
  const roleIds: Record<string, string> = {};
  for (const r of ROLE_TEMPLATES) {
    const row = await one(`insert into roles(company_id, key, name, description, permissions, approval_limit, is_system) values ($1,$2,$3,$4,$5,$6,true) returning id`,
      [co.id, r.key, r.name, r.description, r.permissions, r.approvalLimit ?? null], c);
    roleIds[r.key] = row.id;
  }
  for (const kind of APPROVAL_KINDS) {
    const p = await one(`insert into approval_policies(company_id, kind, name) values ($1,$2,$3) returning id`, [co.id, kind, `${kind[0].toUpperCase()}${kind.slice(1)} approvals`], c);
    let n = 1;
    for (const s of DEFAULT_POLICIES[kind]) {
      await q(`insert into approval_policy_steps(policy_id, step_no, name, min_amount, approver_type, approver_role_key) values ($1,$2,$3,$4,$5,$6)`,
        [p.id, n++, s.name, s.min_amount, s.approver_type, s.approver_role_key ?? null], c);
    }
  }
  for (const [name, quota] of [["Casual leave", 12], ["Sick leave", 8], ["Earned leave", 15], ["Unpaid leave", 0]] as const) {
    await q(`insert into leave_types(company_id, name, annual_quota, paid) values ($1,$2,$3,$4)`, [co.id, name, quota, name !== "Unpaid leave"], c);
  }
  await q(`insert into shifts(company_id, name, start_time, end_time, break_minutes) values ($1,'General','09:30','18:30',60), ($1,'Night (overnight)','22:00','06:00',30)`, [co.id], c);
  await q(`insert into folders(company_id, name, kind) values ($1,'Company',  'company')`, [co.id], c);
  const admin = await one(`insert into users(company_id, email, name, password_hash, status, is_demo) values ($1,lower($2),$3,$4,'active',$5) returning id`,
    [co.id, input.admin.email, input.admin.name, await hashPassword(input.admin.password), !!input.isDemo], c);
  await q(`insert into user_roles(company_id, user_id, role_id, scope_type) values ($1,$2,$3,'company'), ($1,$2,$4,'self')`,
    [co.id, admin.id, roleIds.super_admin, roleIds.employee], c);
  await q(`insert into employees(company_id, user_id, name, work_email, title, employee_code, start_date, is_demo) values ($1,$2,$3,lower($4),'Administrator','E0001',current_date,$5)`,
    [co.id, admin.id, input.admin.name, input.admin.email, !!input.isDemo], c);
  await q(`insert into sequences(company_id,name,value) values ($1,'employee',1)`, [co.id], c);
  return { company: co, adminId: admin.id as string, roleIds };
}

export async function roleIdMap(c: PoolClient, companyId: string): Promise<Record<string, string>> {
  const rows = await q(`select key, id from roles where company_id=$1`, [companyId], c);
  return Object.fromEntries(rows.map((r) => [r.key, r.id]));
}

/** Folder for a department/project/employee, created on first use. */
export async function ensureFolder(c: PoolClient, companyId: string, kind: "department" | "project" | "employee", refId: string, name: string) {
  const col = kind === "department" ? "department_id" : kind === "project" ? "project_id" : "employee_id";
  const f = await one(`select id from folders where company_id=$1 and kind=$2 and ${col}=$3`, [companyId, kind, refId], c);
  if (f) return f.id as string;
  const n = await one(`insert into folders(company_id, name, kind, ${col}) values ($1,$2,$3,$4) returning id`, [companyId, name, kind, refId], c);
  return n.id as string;
}
