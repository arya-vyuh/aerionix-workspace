import { need, needModule, SP } from "@/lib/page";
import { q } from "@/lib/db";
import { can } from "@/lib/ctx";
import { Forbidden, PageHead, Table, Card } from "@/components/ui";
import { Form, FilterBar } from "@/components/client";
import { CrmTabs } from "../tabs";
import { inr } from "@/lib/format";
export const metadata = { title: "Companies & contacts" };
export default async function Page({ searchParams }: { searchParams: SP }) {
  const ctx = await need(); needModule(ctx, "crm");
  if (!can(ctx, "crm.read")) return <Forbidden what="CRM" />;
  const sp = await searchParams;
  const params: unknown[] = [ctx.company.id];
  let where = "c.company_id=$1";
  if (sp.q) { params.push(`%${sp.q}%`); where += ` and (c.name ilike $${params.length} or c.city ilike $${params.length})`; }
  const rows = await q(`select c.*, u.name owner_name, (select count(*) from crm_contacts where crm_company_id=c.id) contacts, (select coalesce(sum(amount),0) from opportunities where crm_company_id=c.id and stage not in ('lost')) pipeline from crm_companies c left join users u on u.id=c.owner_id where ${where} order by c.name`, params);
  return <div className="content">
    <PageHead title="Companies & contacts" />
    <CrmTabs current="/crm/companies" />
    <FilterBar values={sp as any} fields={[{ name: "q", label: "Search companies" }]} />
    <div className="split"><Table head={["Company", "Industry", "City", "#Contacts", "#Pipeline", "Owner"]}>{rows.map((c) => <tr key={c.id}><td><a className="row-link" href={`/crm/companies/${c.id}`}>{c.name}</a></td><td>{c.industry}</td><td>{c.city}</td><td className="num">{c.contacts}</td><td className="num">{inr(c.pipeline, { decimals: 0 })}</td><td>{c.owner_name}</td></tr>)}</Table>
      {can(ctx, "crm.write") && <Card title="Add company"><Form action="/api/crm/companies" redirect="/crm/companies/{id}" submitLabel="Add company" fields={[{ name: "name", label: "Name", required: true }, { name: "industry", label: "Industry" }, { name: "city", label: "City" }, { name: "website", label: "Website" }, { name: "gstin", label: "GSTIN" }]} /></Card>}</div>
  </div>;
}
