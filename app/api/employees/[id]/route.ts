import { api, audit, body, notFound } from "@/lib/api";
import { one } from "@/lib/db";
import { ApiError, can, employeeInScope, requirePerm } from "@/lib/ctx";
import { redactEmployee, SENSITIVE_FIELDS } from "@/lib/services/people";
import { EmployeeSchema } from "@/lib/schemas";
import { checkRefs } from "@/lib/services/crud";

export const GET = api<{ id: string }>(async (ctx, _req, { id }) => {
  const e = await one(`select * from employees where id=$1 and company_id=$2`, [id, ctx.company.id]);
  if (!e || !(ctx.employee?.id === id || (can(ctx, "employees.read") && employeeInScope(ctx, "employees.read", e)))) throw notFound("Employee");
  const out = redactEmployee(ctx, e);
  if (out._access.sensitive && !out._access.self) await audit(undefined as any, ctx, "employee", id, "read_sensitive");
  return out;
}, { module: "people" });

export const PATCH = api<{ id: string }>(async (ctx, req, { id }) => {
  requirePerm(ctx, "employees.manage");
  const e = await one(`select * from employees where id=$1 and company_id=$2`, [id, ctx.company.id]);
  if (!e || !employeeInScope(ctx, "employees.manage", e)) throw notFound("Employee");
  const b = await body(req, EmployeeSchema.partial());
  await checkRefs(ctx, b);
  const keys = Object.keys(b).filter((k) => (b as any)[k] !== undefined);
  if (keys.some((k) => SENSITIVE_FIELDS.includes(k)) && !(can(ctx, "employees.sensitive") && employeeInScope(ctx, "employees.sensitive", e))) throw new ApiError(403, "You can't change sensitive fields for this employee.");
  if (b.manager_id === id) throw new ApiError(422, "An employee can't report to themselves.", { manager_id: "Pick someone else" });
  if (!keys.length) return { ok: true };
  await one(`update employees set ${keys.map((k, i) => `${k}=$${i + 2}`).join(",")}, updated_at=now() where id=$1`, [id, ...keys.map((k) => (b as any)[k])]);
  const changes: Record<string, any> = {};
  for (const k of keys) changes[k] = SENSITIVE_FIELDS.includes(k) ? "[changed]" : { from: e[k], to: (b as any)[k] };
  await audit(undefined as any, ctx, "employee", id, "update", changes);
  return { ok: true };
}, { module: "people" });
