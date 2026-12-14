import { can, Ctx, isAdmin, projectScopeSql, scopeOf } from "../ctx";
import { one } from "../db";

/** SQL predicate for documents (alias d) joined to folders (alias f) the viewer can access. Used by lists, search, previews and downloads. */
export function docScopeSql(ctx: Ctx, params: unknown[]) {
  if (!ctx.modules.has("documents")) return "false";
  if (isAdmin(ctx) || scopeOf(ctx, "documents.manage").all) return "true";
  params.push(ctx.user.id); const me = `$${params.length}`;
  const parts = [`d.owner_id = ${me}`, `exists (select 1 from document_shares s where s.document_id=d.id and s.user_id=${me})`, `(f.kind='personal' and f.owner_id=${me})`];
  if (can(ctx, "documents.read")) {
    parts.push(`f.kind='company'`);
    const pp: unknown[] = [];
    const pred = projectScopeSql(ctx, "p", params);
    void pp;
    parts.push(`(f.kind='project' and f.project_id in (select p.id from projects p where p.company_id=d.company_id and ${pred}))`);
    const depts = [...new Set([ctx.employee?.department_id, ...scopeOf(ctx, "documents.read").departments].filter(Boolean))];
    if (depts.length) { params.push(depts); parts.push(`(f.kind='department' and f.department_id = any($${params.length}::uuid[]))`); }
  }
  if (ctx.employee) { params.push(ctx.employee.id); parts.push(`(f.kind='employee' and f.employee_id=$${params.length})`); }
  const hr = scopeOf(ctx, "hr.confidential");
  if (hr.all) parts.push(`f.kind='employee'`);
  else if (hr.departments.length) { params.push(hr.departments); parts.push(`(f.kind='employee' and f.employee_id in (select id from employees where department_id = any($${params.length}::uuid[])))`); }
  return `(${parts.join(" or ")})`;
}

export async function loadDocument(ctx: Ctx, id: string) {
  const params: unknown[] = [id, ctx.company.id];
  return one(`select d.*, f.kind folder_kind, f.name folder_name, f.project_id, f.department_id, f.employee_id, u.name owner_name
              from documents d join folders f on f.id=d.folder_id left join users u on u.id=d.owner_id
              where d.id=$1 and d.company_id=$2 and ${docScopeSql(ctx, params)}`, params);
}

export function canWriteFolder(ctx: Ctx, f: any) {
  if (isAdmin(ctx) || scopeOf(ctx, "documents.manage").all) return true;
  if (f.kind === "personal") return f.owner_id === ctx.user.id;
  if (f.kind === "project") return ctx.projectIds.includes(f.project_id);
  if (f.kind === "department") return ctx.employee?.department_id === f.department_id;
  if (f.kind === "employee") return can(ctx, "hr.confidential") || ctx.employee?.id === f.employee_id;
  return can(ctx, "documents.read");
}
