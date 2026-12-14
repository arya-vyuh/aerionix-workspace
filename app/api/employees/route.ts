import { z } from "zod";
import { api, audit, body, zDate, zOptId, zOptText } from "@/lib/api";
import { one, q, tx } from "@/lib/db";
import { ApiError, can, employeeScopeSql, requirePerm, scopeOf } from "@/lib/ctx";
import { redactEmployee, ensureBalances } from "@/lib/services/people";
import { EmployeeSchema } from "@/lib/schemas";
import { checkRefs } from "@/lib/services/crud";

export const GET = api(async (ctx, req) => {
  requirePerm(ctx, "employees.read");
  const params: unknown[] = [ctx.company.id];
  const qs = req.nextUrl.searchParams.get("q");
  let where = `e.company_id=$1 and ${employeeScopeSql(ctx, "employees.read", "e", params)}`;
  if (qs) { params.push(`%${qs}%`); where += ` and (e.name ilike $${params.length} or e.title ilike $${params.length} or array_to_string(e.skills,' ') ilike $${params.length})`; }
  const rows = await q(`select e.* from employees e where ${where} order by e.name limit 500`, params);
  return { employees: rows.map((r) => redactEmployee(ctx, r)) };
}, { module: "people" });

export const POST = api(async (ctx, req) => {
  requirePerm(ctx, "employees.manage");
  const b = await body(req, EmployeeSchema);
  await checkRefs(ctx, b);
  const s = scopeOf(ctx, "employees.manage");
  if (!s.all && !(b.department_id && s.departments.includes(b.department_id))) throw new ApiError(403, "You can add employees only to departments you manage.");
  const sensitive = ["date_of_birth", "pan", "bank_account", "ifsc", "annual_ctc", "end_date"].filter((k) => (b as any)[k] != null);
  if (sensitive.length && !can(ctx, "employees.sensitive")) throw new ApiError(403, "You can't set sensitive fields.");
  return tx(async (c) => {
    const seq = await one(`insert into sequences(company_id,name,value) values ($1,'employee',1) on conflict (company_id,name) do update set value=sequences.value+1 returning value`, [ctx.company.id], c);
    const keys = Object.keys(b).filter((k) => (b as any)[k] !== undefined);
    const row = await one(`insert into employees(company_id, employee_code, ${keys.join(",")}) values ($1,$2,${keys.map((_, i) => `$${i + 3}`).join(",")}) returning id`,
      [ctx.company.id, `E${String(seq.value).padStart(4, "0")}`, ...keys.map((k) => (b as any)[k])], c);
    await ensureBalances(c, ctx.company.id, row.id, new Date().getFullYear());
    await audit(c, ctx, "employee", row.id, "create", { name: b.name, sensitive_fields_set: sensitive });
    return { id: row.id };
  });
}, { module: "people" });
