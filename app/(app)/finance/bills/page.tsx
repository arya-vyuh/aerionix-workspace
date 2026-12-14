import { need, needModule, SP } from "@/lib/page";
import { q } from "@/lib/db";
import { PageHead, Status, Table, Empty, Forbidden } from "@/components/ui";
import { FilterBar } from "@/components/client";
import { FinanceTabs, financeCompanyWide } from "../tabs";
import { date, inr, label } from "@/lib/format";
export const metadata = { title: "Supplier bills" };
export default async function Page({ searchParams }: { searchParams: SP }) {
  const ctx = await need(); needModule(ctx, "finance");
  if (!financeCompanyWide(ctx)) return <Forbidden what="supplier bills" />;
  const sp = await searchParams;
  const params: unknown[] = [ctx.company.id]; let where = "b.company_id=$1";
  if (sp.status) { params.push(sp.status); where += ` and b.status=$${params.length}`; }
  if (sp.q) { params.push(`%${sp.q}%`); where += ` and (b.bill_number ilike $${params.length} or v.name ilike $${params.length} or po.number ilike $${params.length})`; }
  const rows = await q(`select b.*, v.name vendor, po.number po_number, p.code project_code from vendor_bills b join vendors v on v.id=b.vendor_id left join purchase_orders po on po.id=b.po_id left join projects p on p.id=b.project_id where ${where} order by b.bill_date desc limit 300`, params);
  return <div className="content">
    <PageHead title="Supplier bills" meta="Bills are recorded from a purchase order, so they can only cover goods that were received (3-way match)." />
    <FinanceTabs ctx={ctx} current="/finance/bills" />
    <FilterBar values={sp as any} fields={[{ name: "q", label: "Search bill, vendor or PO" }, { name: "status", label: "Status", options: ["open", "partially_paid", "paid", "void"].map((s) => ({ value: s, label: label(s) })) }]} />
    {rows.length === 0 ? <Empty title="No supplier bills">Open a purchase order with received goods to record its bill.</Empty> :
    <Table head={["Bill", "Vendor", "PO", "Project", "Bill date", "Due", "#Excl. GST", "#Total", "#Paid", "Status"]}>
      {rows.map((r) => <tr key={r.id}><td><a className="row-link" href={`/finance/bills/${r.id}`}>{r.bill_number}</a></td><td>{r.vendor}</td><td>{r.po_id ? <a href={`/purchasing/orders/${r.po_id}`}>{r.po_number}</a> : "—"}</td><td>{r.project_code ?? "—"}</td>
        <td>{date(r.bill_date)}</td><td>{date(r.due_date)}</td><td className="num">{inr(r.subtotal)}</td><td className="num">{inr(r.total)}</td><td className="num">{inr(r.amount_paid)}</td><td><Status s={r.status} /></td></tr>)}
    </Table>}
  </div>;
}
