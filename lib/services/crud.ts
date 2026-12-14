import { ApiError, Ctx } from "../ctx";
import { one, q } from "../db";
import { audit } from "../api";

const REFS: Record<string, string> = {
  crm_company_id: "crm_companies", contact_id: "crm_contacts", opportunity_id: "opportunities", lead_id: "leads", owner_id: "users", author_id: "users",
  opening_id: "job_openings", project_id: "projects", department_id: "departments", manager_id: "employees", vendor_id: "vendors", part_id: "parts",
  shift_id: "shifts", hiring_manager_id: "users", interviewer_id: "users", employee_id: "employees", head_user_id: "users",
};
/** Reject references to rows in another company (FKs alone don't enforce tenancy). */
export async function checkRefs(ctx: Ctx, data: Record<string, any>) {
  for (const [k, v] of Object.entries(data)) {
    const t = REFS[k];
    if (!t || v == null) continue;
    const r = await one(`select 1 from ${t} where id=$1 and company_id=$2`, [v, ctx.company.id]);
    if (!r) throw new ApiError(422, "Pick a valid record.", { [k]: "Not found in this company" });
  }
}

/** Minimal safe CRUD for simple company-scoped tables with a fixed column whitelist. */
export async function insertRow(ctx: Ctx, table: string, cols: string[], data: Record<string, any>) {
  await checkRefs(ctx, data);
  const keys = cols.filter((k) => data[k] !== undefined);
  const vals = keys.map((k) => data[k]);
  const row = await one(`insert into ${table}(company_id, ${keys.join(",")}) values ($1, ${keys.map((_, i) => `$${i + 2}`).join(",")}) returning *`, [ctx.company.id, ...vals]);
  await audit(undefined as any, ctx, table, row.id, "create", data);
  return row;
}
export async function updateRow(ctx: Ctx, table: string, id: string, cols: string[], data: Record<string, any>) {
  const keys = cols.filter((k) => data[k] !== undefined);
  if (!keys.length) throw new ApiError(422, "Nothing to update.");
  await checkRefs(ctx, data);
  const before = await one(`select * from ${table} where id=$1 and company_id=$2`, [id, ctx.company.id]);
  if (!before) throw new ApiError(404, "Not found or you don't have access.");
  const row = await one(`update ${table} set ${keys.map((k, i) => `${k}=$${i + 3}`).join(",")} where id=$1 and company_id=$2 returning *`, [id, ctx.company.id, ...keys.map((k) => data[k])]);
  const changes: Record<string, any> = {};
  for (const k of keys) if (JSON.stringify(before[k]) !== JSON.stringify(row[k])) changes[k] = { from: before[k], to: row[k] };
  await audit(undefined as any, ctx, table, id, "update", changes);
  return row;
}
export async function listRows(ctx: Ctx, table: string, search: string[], qs: string | null, order = "created_at desc", extra = "", extraParams: unknown[] = []) {
  const params: unknown[] = [ctx.company.id, ...extraParams];
  let where = `company_id=$1 ${extra}`;
  if (qs) { params.push(`%${qs}%`); where += ` and (${search.map((s) => `${s}::text ilike $${params.length}`).join(" or ")})`; }
  return q(`select * from ${table} where ${where} order by ${order} limit 500`, params);
}
