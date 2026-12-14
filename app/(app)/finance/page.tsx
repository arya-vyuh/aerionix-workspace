import { Fragment } from "react";
import { redirect } from "next/navigation";
import { need, needModule } from "@/lib/page";
import { q } from "@/lib/db";
import { can, projectScopeSql } from "@/lib/ctx";
import { PageHead, Kpi, Card, Table, Bar } from "@/components/ui";
import { FinanceTabs, financeCompanyWide } from "./tabs";
import { companyFinancials, projectFinancials, METRIC_DEFINITIONS } from "@/lib/services/finance";
import { inr, inrShort } from "@/lib/format";
export const metadata = { title: "Finance" };
export default async function Page() {
  const ctx = await need(); needModule(ctx, "finance");
  if (!can(ctx, "finance.read")) redirect("/finance/expenses");
  const wide = financeCompanyWide(ctx);
  const f = wide ? await companyFinancials(ctx.company.id) : null;
  const params: unknown[] = [ctx.company.id];
  const projects = await q(`select p.id, p.code, p.name, p.budget from projects p where p.company_id=$1 and p.status not in ('cancelled','completed') and ${projectScopeSql(ctx, "p", params)} order by p.code`, params);
  const pf = await Promise.all(projects.map(async (p) => ({ ...p, f: await projectFinancials(p.id) })));
  return <div className="content">
    <PageHead title="Finance" meta={wide ? "Company-wide. Amounts exclude GST unless labelled cash." : "Projects in your scope. Amounts exclude GST unless labelled cash."} />
    <FinanceTabs ctx={ctx} current="/finance" />
    {f && <section aria-label="Company figures" className="grid g4">
      <Kpi label="Invoiced revenue" value={inrShort(f.invoiced)} href="/finance/invoices" hint="Excl. GST" />
      <Kpi label="Cash received" value={inrShort(f.cash_received)} href="/finance/invoices" hint={`${inrShort(f.receivable)} receivable`} />
      <Kpi label="Open purchase commitments" value={inrShort(f.open_commitment)} href="/purchasing/orders" hint={`of ${inrShort(f.committed)} committed on POs`} />
      <Kpi label="Actual costs" value={inrShort(f.actual_cost)} href="/finance/bills" hint="Bills + expenses + stock issued" />
      <Kpi label="Cash paid" value={inrShort(f.cash_paid)} href="/finance/bills" hint="Supplier payments + reimbursements" />
      <Kpi label="Payable to suppliers" value={inrShort(f.payable)} href="/finance/bills?status=open" hint="Incl. GST" />
      <Kpi label="Expenses to reimburse" value={inrShort(f.expenses_to_reimburse)} href="/finance/expenses?status=approved" />
      <Kpi label="Active project budgets" value={inrShort(f.budget)} href="/reports" />
    </section>}
    <Card title="Project spend against budget">
      {pf.length === 0 ? <p className="muted">No active projects in your scope.</p> :
      <Table head={["Project", "#Budget", "#Actual", "#Open commitments", "#Forecast", "#Remaining", "Forecast vs budget", "#Invoiced", "#Cash received"]}>
        {pf.map((p) => <tr key={p.id}><td><a className="row-link" href={`/projects/${p.id}?tab=costs`}>{p.code}</a> <span className="subtle">{p.name}</span></td>
          <td className="num">{inr(p.f.budget)}</td><td className="num">{inr(p.f.actual_cost)}</td><td className="num">{inr(p.f.open_commitment)}</td><td className="num">{inr(p.f.forecast)}</td>
          <td className="num" style={{ color: p.f.remaining_budget < 0 ? "var(--bad)" : undefined }}>{inr(p.f.remaining_budget)}{p.f.remaining_budget < 0 && " (over)"}</td>
          <td style={{ minWidth: 160 }}><Bar label={`${p.code} forecast vs budget`} value={p.f.forecast} max={p.f.budget || 1} text={p.f.budget ? `${Math.round((p.f.forecast / p.f.budget) * 100)}%` : "No budget"} over={p.f.forecast > p.f.budget} /></td>
          <td className="num">{inr(p.f.invoiced)}</td><td className="num">{inr(p.f.cash_received)}</td></tr>)}
      </Table>}
    </Card>
    <Card title="How these figures are calculated" id="definitions">
      <dl className="props">{METRIC_DEFINITIONS.map((m) => <Fragment key={m.name}><dt>{m.name}</dt><dd>{m.def}</dd></Fragment>)}</dl>
    </Card>
  </div>;
}
