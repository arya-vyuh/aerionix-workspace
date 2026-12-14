import { need, needModule } from "@/lib/page";
import { q } from "@/lib/db";
import { projectScopeSql } from "@/lib/ctx";
import { PageHead, Card } from "@/components/ui";
import { Form } from "@/components/client";
import { todayIST } from "@/lib/format";
export const metadata = { title: "Submit expense" };
export default async function Page() {
  const ctx = await need(); needModule(ctx, "finance");
  const params: unknown[] = [ctx.company.id];
  const projects = (await q(`select p.id, p.code, p.name from projects p where p.company_id=$1 and p.status not in ('cancelled','completed') and ${projectScopeSql(ctx, "p", params)} order by p.code`, params)).map((p) => ({ value: p.id, label: `${p.code} ${p.name}` }));
  return <div className="content narrow">
    <PageHead title="Submit expense" crumbs={[{ href: "/finance/expenses", label: "Expenses" }]} meta="Goes to your manager for approval. Above ₹25,000 finance approves too." />
    {!ctx.employee ? <p className="alert bad">Your user isn't linked to an employee record, so expenses can't be submitted.</p> :
    <Card><Form action="/api/finance/expenses" redirect="/finance/expenses" submitLabel="Submit for approval" cancelHref="/finance/expenses" initial={{ spent_on: todayIST() }}
      fields={[[{ name: "amount", label: "Amount (₹)", type: "number", step: "0.01", required: true }, { name: "spent_on", label: "Date spent", type: "date", required: true }],
        [{ name: "category", label: "Category", type: "select", required: true, options: ["Travel", "Local conveyance", "Meals", "Components", "Tools", "Shipping", "Other"].map((c) => ({ value: c, label: c })) }, { name: "project_id", label: "Project", type: "select", options: projects }],
        { name: "description", label: "Description", required: true, full: true }]} /></Card>}
  </div>;
}
