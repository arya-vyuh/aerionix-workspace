import { need, needModule, SP } from "@/lib/page";
import { q } from "@/lib/db";
import { can } from "@/lib/ctx";
import { PageHead, Card, Forbidden } from "@/components/ui";
import { Form } from "@/components/client";
import { todayIST } from "@/lib/format";
export const metadata = { title: "New invoice" };
export default async function Page({ searchParams }: { searchParams: SP }) {
  const ctx = await need(); needModule(ctx, "finance");
  if (!can(ctx, "finance.write")) return <Forbidden what="invoicing" />;
  const sp = await searchParams;
  const customers = ctx.modules.has("crm") ? (await q(`select id, name from crm_companies where company_id=$1 order by name`, [ctx.company.id])).map((c) => ({ value: c.id, label: c.name })) : [];
  const projects = (await q(`select id, code, name from projects where company_id=$1 and status<>'cancelled' order by code`, [ctx.company.id])).map((p) => ({ value: p.id, label: `${p.code} ${p.name}` }));
  return <div className="content narrow">
    <PageHead title="New customer invoice" crumbs={[{ href: "/finance/invoices", label: "Invoices" }]} meta={`Issued by ${ctx.company.legal_name}. GST is added on top of the amount.`} />
    <Card><Form action="/api/finance/invoices" redirect="/finance/invoices/{id}" submitLabel="Raise invoice" cancelHref="/finance/invoices"
      initial={{ issue_date: todayIST(), gst_rate: 18, project_id: sp.project ?? "", crm_company_id: sp.customer ?? "" }}
      fields={[[{ name: "crm_company_id", label: "Customer", type: "select", options: customers }, { name: "project_id", label: "Project", type: "select", options: projects }],
        [{ name: "issue_date", label: "Issue date", type: "date", required: true }, { name: "due_date", label: "Due date", type: "date" }],
        [{ name: "subtotal", label: "Amount excl. GST (₹)", type: "number", required: true, step: "0.01" }, { name: "gst_rate", label: "GST rate (%)", type: "number", step: "0.01" }],
        { name: "description", label: "Description", type: "textarea", full: true }]} /></Card>
  </div>;
}
