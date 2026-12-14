import { need, needModule, SP } from "@/lib/page";
import { q } from "@/lib/db";
import { can, employeeScopeSql } from "@/lib/ctx";
import { PageHead, Status, Table, Empty } from "@/components/ui";
import { ActionButton, FilterBar } from "@/components/client";
import { FinanceTabs } from "../tabs";
import { date, inr, label } from "@/lib/format";
export const metadata = { title: "Expenses" };
export default async function Page({ searchParams }: { searchParams: SP }) {
  const ctx = await need(); needModule(ctx, "finance");
  const sp = await searchParams;
  const params: unknown[] = [ctx.company.id];
  // Own expenses always; finance sees everything; managers see their team's through finance.read scope.
  let where = `x.company_id=$1 and ${can(ctx, "finance.bills") ? employeeScopeSql(ctx, "finance.bills", "e", params) : can(ctx, "finance.read") ? employeeScopeSql(ctx, "finance.read", "e", params) : (params.push(ctx.employee?.id ?? null), `e.id=$${params.length}`)}`;
  if (sp.status) { params.push(sp.status); where += ` and x.status=$${params.length}`; }
  const rows = await q(`select x.*, e.name employee, p.code project_code from expenses x join employees e on e.id=x.employee_id left join projects p on p.id=x.project_id where ${where} order by x.spent_on desc limit 300`, params);
  return <div className="content">
    <PageHead title="Expenses" actions={ctx.employee ? <a className="btn primary" href="/finance/expenses/new">Submit expense</a> : undefined} />
    <FinanceTabs ctx={ctx} current="/finance/expenses" />
    <FilterBar values={sp as any} fields={[{ name: "status", label: "Status", options: ["pending", "approved", "rejected", "reimbursed", "withdrawn"].map((s) => ({ value: s, label: label(s) })) }]} />
    {rows.length === 0 ? <Empty title="No expenses">Submitted expenses go to your manager, then finance above ₹25,000.</Empty> :
    <Table head={["Spent on", "Employee", "Description", "Category", "Project", "#Amount", "Status", ""]}>
      {rows.map((r) => <tr key={r.id}><td>{date(r.spent_on)}</td><td>{r.employee}</td><td>{r.description}</td><td>{r.category}</td><td>{r.project_code ?? "—"}</td><td className="num">{inr(r.amount)}</td>
        <td><Status s={r.status} />{r.approval_request_id && <div><a className="subtle" href={`/approvals/${r.approval_request_id}`}>Approval</a></div>}</td>
        <td>{r.status === "approved" && can(ctx, "finance.bills") && <ActionButton url={`/api/finance/expenses/${r.id}/reimburse`} label="Mark reimbursed" small confirm={`Record that ${inr(r.amount)} was paid to ${r.employee}?`} done="Reimbursed." />}</td></tr>)}
    </Table>}
  </div>;
}
