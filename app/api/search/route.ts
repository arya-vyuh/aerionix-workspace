import { api } from "@/lib/api";
import { q } from "@/lib/db";
import { can, Ctx, employeeScopeSql, projectScopeSql, scopeOf } from "@/lib/ctx";
import { poScopeSql, prScopeSql } from "@/lib/services/purchasing";
import { docScopeSql } from "@/lib/services/documents";

/** Global search. Every source applies the same server-side access predicate as its list page. */
export async function search(ctx: Ctx, term: string) {
  const like = `%${term}%`;
  const out: { type: string; title: string; subtitle?: string; href: string }[] = [];
  const run = async (sql: string, params: unknown[], map: (r: any) => (typeof out)[number]) => { for (const r of await q(sql, params)) out.push(map(r)); };
  const tasks: Promise<void>[] = [];
  const m = ctx.modules;

  if (m.has("people") && can(ctx, "employees.read")) {
    const p: unknown[] = [ctx.company.id, like];
    tasks.push(run(`select e.id, e.name, e.title from employees e where e.company_id=$1 and (e.name ilike $2 or e.title ilike $2 or array_to_string(e.skills,' ') ilike $2) and ${employeeScopeSql(ctx, "employees.read", "e", p)} limit 6`, p,
      (r) => ({ type: "People", title: r.name, subtitle: r.title, href: `/people/${r.id}` })));
  }
  if (m.has("projects")) {
    const p: unknown[] = [ctx.company.id, like];
    tasks.push(run(`select p.id, p.code, p.name from projects p where p.company_id=$1 and (p.name ilike $2 or p.code ilike $2) and ${projectScopeSql(ctx, "p", p)} limit 6`, p,
      (r) => ({ type: "Projects", title: `${r.code} ${r.name}`, href: `/projects/${r.id}` })));
    const tp: unknown[] = [ctx.company.id, like, ctx.user.id];
    const ps = projectScopeSql(ctx, "p", tp);
    tasks.push(run(`select t.id, t.title, t.status from tasks t left join projects p on p.id=t.project_id where t.company_id=$1 and t.title ilike $2
                    and (t.assignee_id=$3 or t.creator_id=$3 or (p.id is not null and ${ps})) limit 6`, tp,
      (r) => ({ type: "Tasks", title: r.title, subtitle: r.status.replace("_", " "), href: `/tasks/${r.id}` })));
  }
  if (m.has("purchasing")) {
    const p: unknown[] = [ctx.company.id, like];
    tasks.push(run(`select pr.id, pr.number, pr.title, pr.status from purchase_requests pr where pr.company_id=$1 and (pr.number ilike $2 or pr.title ilike $2) and ${prScopeSql(ctx, p)} limit 5`, p,
      (r) => ({ type: "Purchase requests", title: `${r.number} ${r.title}`, subtitle: r.status, href: `/purchasing/requests/${r.id}` })));
    if (can(ctx, "purchasing.read")) {
      const pp: unknown[] = [ctx.company.id, like];
      tasks.push(run(`select po.id, po.number, v.name from purchase_orders po join vendors v on v.id=po.vendor_id where po.company_id=$1 and (po.number ilike $2 or v.name ilike $2) and ${poScopeSql(ctx, pp)} limit 5`, pp,
        (r) => ({ type: "Purchase orders", title: r.number, subtitle: r.name, href: `/purchasing/orders/${r.id}` })));
      tasks.push(run(`select id, name, city from vendors where company_id=$1 and (name ilike $2 or array_to_string(capabilities,' ') ilike $2) limit 5`, [ctx.company.id, like],
        (r) => ({ type: "Vendors", title: r.name, subtitle: r.city, href: `/purchasing/vendors/${r.id}` })));
      tasks.push(run(`select id, sku, name from parts where company_id=$1 and (sku ilike $2 or name ilike $2) limit 5`, [ctx.company.id, like],
        (r) => ({ type: "Parts", title: `${r.sku} ${r.name}`, href: `/purchasing/parts/${r.id}` })));
    }
  }
  if (m.has("crm") && can(ctx, "crm.read")) {
    tasks.push(run(`select id, name, city from crm_companies where company_id=$1 and name ilike $2 limit 5`, [ctx.company.id, like], (r) => ({ type: "Customers", title: r.name, subtitle: r.city, href: `/crm/companies/${r.id}` })));
    tasks.push(run(`select id, name, stage from opportunities where company_id=$1 and name ilike $2 limit 5`, [ctx.company.id, like], (r) => ({ type: "Opportunities", title: r.name, subtitle: r.stage, href: `/crm/opportunities/${r.id}` })));
  }
  if (m.has("finance") && scopeOf(ctx, "finance.read").all) {
    tasks.push(run(`select id, number, description from invoices where company_id=$1 and (number ilike $2 or description ilike $2) limit 5`, [ctx.company.id, like], (r) => ({ type: "Invoices", title: r.number, subtitle: r.description, href: `/finance/invoices/${r.id}` })));
  }
  if (m.has("documents")) {
    const p: unknown[] = [ctx.company.id, like];
    tasks.push(run(`select d.id, d.title, f.name folder from documents d join folders f on f.id=d.folder_id where d.company_id=$1 and (d.title ilike $2 or d.description ilike $2) and ${docScopeSql(ctx, p)} limit 6`, p,
      (r) => ({ type: "Documents", title: r.title, subtitle: r.folder, href: `/documents/${r.id}` })));
  }
  await Promise.all(tasks);
  return out;
}

export const GET = api(async (ctx, req) => {
  const term = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 100);
  if (term.length < 2) return { results: [] };
  return { results: await search(ctx, term) };
});
