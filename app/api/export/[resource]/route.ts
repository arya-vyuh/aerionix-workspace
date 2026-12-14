import { api, audit } from "@/lib/api";
import { q } from "@/lib/db";
import { ApiError, can, employeeScopeSql, projectScopeSql, requireModule, requirePerm, scopeOf } from "@/lib/ctx";
import { redactEmployee } from "@/lib/services/people";
import { prScopeSql, poScopeSql } from "@/lib/services/purchasing";

const csv = (rows: Record<string, any>[], cols: string[]) =>
  [cols.join(","), ...rows.map((r) => cols.map((c) => { const v = r[c] ?? ""; const s = Array.isArray(v) ? v.join("; ") : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(","))].join("\n");

/** CSV exports apply the same row and field permissions as the screens. */
export const GET = api<{ resource: string }>(async (ctx, _req, { resource }) => {
  let rows: any[] = [], cols: string[] = [];
  if (resource === "employees") {
    requireModule(ctx, "people"); requirePerm(ctx, "employees.read");
    const p: unknown[] = [ctx.company.id];
    rows = (await q(`select e.*, d.name department from employees e left join departments d on d.id=e.department_id where e.company_id=$1 and ${employeeScopeSql(ctx, "employees.read", "e", p)} order by e.name`, p)).map((r) => redactEmployee(ctx, r));
    cols = ["employee_code", "name", "title", "department", "work_email", "employment_status", "start_date"];
    if (rows.length && rows.every((r) => r._access.sensitive)) cols.push("annual_ctc", "pan");
  } else if (resource === "projects") {
    requireModule(ctx, "projects");
    const p: unknown[] = [ctx.company.id];
    rows = await q(`select p.code, p.name, p.status, p.health, p.start_date, p.due_date, p.budget from projects p where p.company_id=$1 and ${projectScopeSql(ctx, "p", p)} order by p.code`, p);
    cols = ["code", "name", "status", "health", "start_date", "due_date", "budget"];
  } else if (resource === "purchase-requests") {
    requireModule(ctx, "purchasing");
    const p: unknown[] = [ctx.company.id];
    rows = await q(`select pr.number, pr.title, pr.status, pr.created_at::date created from purchase_requests pr where pr.company_id=$1 and ${prScopeSql(ctx, p)} order by pr.number`, p);
    cols = ["number", "title", "status", "created"];
  } else if (resource === "purchase-orders") {
    requireModule(ctx, "purchasing"); requirePerm(ctx, "purchasing.read");
    const p: unknown[] = [ctx.company.id];
    rows = await q(`select po.number, v.name vendor, po.status, po.issue_date, po.subtotal, po.tax, po.total, po.legal_entity_name from purchase_orders po join vendors v on v.id=po.vendor_id where po.company_id=$1 and ${poScopeSql(ctx, p)} order by po.number`, p);
    cols = ["number", "vendor", "status", "issue_date", "subtotal", "tax", "total", "legal_entity_name"];
  } else if (resource === "invoices") {
    requireModule(ctx, "finance"); requirePerm(ctx, "finance.read");
    if (!scopeOf(ctx, "finance.read").all) throw new ApiError(403, "Customer invoices are limited to company-wide finance roles.");
    rows = await q(`select number, issue_date, due_date, subtotal, tax, total, amount_received, status from invoices where company_id=$1 order by number`, [ctx.company.id]);
    cols = ["number", "issue_date", "due_date", "subtotal", "tax", "total", "amount_received", "status"];
  } else if (resource === "audit") {
    if (!can(ctx, "audit.read")) throw new ApiError(403, "No access to the audit log.");
    rows = await q(`select a.at, u.name actor, a.entity_type, a.entity_id, a.action, a.changes::text changes, a.ip from audit_log a left join users u on u.id=a.actor_id where a.company_id=$1 order by a.at desc limit 10000`, [ctx.company.id]);
    cols = ["at", "actor", "entity_type", "entity_id", "action", "changes", "ip"];
  } else throw new ApiError(404, "Unknown export");
  await audit(undefined as any, ctx, "export", resource, "export", { rows: rows.length });
  return new Response(csv(rows, cols), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${resource}-${new Date().toISOString().slice(0, 10)}.csv"`, "cache-control": "private, no-store" } });
});
