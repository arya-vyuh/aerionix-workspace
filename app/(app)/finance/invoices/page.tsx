import { need, needModule, SP } from "@/lib/page";
import { q } from "@/lib/db";
import { can } from "@/lib/ctx";
import { PageHead, Status, Table, Empty, Forbidden } from "@/components/ui";
import { FilterBar } from "@/components/client";
import { FinanceTabs, financeCompanyWide } from "../tabs";
import { date, inr, label } from "@/lib/format";
export const metadata = { title: "Customer invoices" };
export default async function Page({ searchParams }: { searchParams: SP }) {
  const ctx = await need(); needModule(ctx, "finance");
  if (!financeCompanyWide(ctx)) return <Forbidden what="customer invoices" />;
  const sp = await searchParams;
  const params: unknown[] = [ctx.company.id]; let where = "i.company_id=$1";
  if (sp.status) { params.push(sp.status); where += ` and i.status=$${params.length}`; }
  if (sp.q) { params.push(`%${sp.q}%`); where += ` and (i.number ilike $${params.length} or c.name ilike $${params.length})`; }
  const rows = await q(`select i.*, c.name customer, p.code project_code from invoices i left join crm_companies c on c.id=i.crm_company_id left join projects p on p.id=i.project_id where ${where} order by i.issue_date desc, i.number desc limit 300`, params);
  return <div className="content">
    <PageHead title="Customer invoices" actions={<>{can(ctx, "finance.write") && <a className="btn primary" href="/finance/invoices/new">New invoice</a>}<a className="btn" href="/api/export/invoices">Export CSV</a></>} />
    <FinanceTabs ctx={ctx} current="/finance/invoices" />
    <FilterBar values={sp as any} fields={[{ name: "q", label: "Search number or customer" }, { name: "status", label: "Status", options: ["issued", "partially_paid", "paid", "void"].map((s) => ({ value: s, label: label(s) })) }]} />
    {rows.length === 0 ? <Empty title="No invoices">Raise an invoice against a customer and project.</Empty> :
    <Table head={["Invoice", "Customer", "Project", "Issued", "Due", "#Excl. GST", "#Total", "#Received", "#Outstanding", "Status"]}>
      {rows.map((r) => <tr key={r.id}><td><a className="row-link" href={`/finance/invoices/${r.id}`}>{r.number}</a></td><td>{r.customer ?? "—"}</td><td>{r.project_code ?? "—"}</td><td>{date(r.issue_date)}</td><td>{date(r.due_date)}</td>
        <td className="num">{inr(r.subtotal)}</td><td className="num">{inr(r.total)}</td><td className="num">{inr(r.amount_received)}</td><td className="num">{inr(Number(r.total) - Number(r.amount_received))}</td><td><Status s={r.status} /></td></tr>)}
    </Table>}
  </div>;
}
