import { ApiError, Ctx } from "../ctx";
import { one, q } from "../db";
import { audit } from "../api";

/** Minimal safe CRUD for simple company-scoped tables with a fixed column whitelist. */
export async function insertRow(ctx: Ctx, table: string, cols: string[], data: Record<string, any>) {
  const keys = cols.filter((k) => data[k] !== undefined);
  const vals = keys.map((k) => data[k]);
  const row = await one(`insert into ${table}(company_id, ${keys.join(",")}) values ($1, ${keys.map((_, i) => `$${i + 2}`).join(",")}) returning *`, [ctx.company.id, ...vals]);
  await audit(undefined as any, ctx, table, row.id, "create", data);
  return row;
}
export async function updateRow(ctx: Ctx, table: string, id: string, cols: string[], data: Record<string, any>) {
  const keys = cols.filter((k) => data[k] !== undefined);
  if (!keys.length) throw new ApiError(422, "Nothing to update.");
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
