import { Fragment } from "react";
import { notFound } from "next/navigation";
import { need } from "@/lib/page";
import { approvalDetail } from "@/lib/approvals";
import { canViewApproval } from "@/lib/services/approvals-access";
import { canSeeLeaveReason } from "@/lib/services/people";
import { one } from "@/lib/db";
import { PageHead, Card } from "@/components/ui";
import { ApprovalPanel } from "@/components/approval-panel";
import { date, inr, label } from "@/lib/format";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await need();
  const { id } = await params;
  const a = await approvalDetail(ctx.company.id, id).catch(() => null);
  if (!a || !(await canViewApproval(ctx, a))) notFound();
  let details: React.ReactNode = null;
  if (a.entity_type === "leave_request") {
    const lr = await one(`select l.*, t.name type_name, e.name employee_name, e.department_id from leave_requests l join leave_types t on t.id=l.leave_type_id join employees e on e.id=l.employee_id where l.id=$1`, [a.entity_id]);
    const bal = await one(`select entitled, used from leave_balances where employee_id=$1 and leave_type_id=$2 and year=$3`, [lr.employee_id, lr.leave_type_id, Number(String(lr.start_date).slice(0, 4))]);
    const reasonOk = await canSeeLeaveReason(ctx, lr);
    details = <dl className="props"><dt>Employee</dt><dd>{lr.employee_name}</dd><dt>Type</dt><dd>{lr.type_name}</dd><dt>Dates</dt><dd>{date(lr.start_date)} to {date(lr.end_date)} ({lr.days} day{Number(lr.days) === 1 ? "" : "s"})</dd>
      <dt>Balance</dt><dd>{bal ? `${Number(bal.entitled) - Number(bal.used)} of ${bal.entitled} days left before this request` : "—"}</dd>
      {reasonOk && <><dt>Reason (private)</dt><dd>{lr.reason ?? "—"}</dd></>}</dl>;
  } else if (a.entity_type === "purchase_request") {
    details = <p><a className="btn" href={`/purchasing/requests/${a.entity_id}`}>Open purchase request and quote comparison</a></p>;
  } else if (a.entity_type === "expense") {
    const e = await one(`select x.*, e.name employee_name, p.code from expenses x join employees e on e.id=x.employee_id left join projects p on p.id=x.project_id where x.id=$1`, [a.entity_id]);
    details = <dl className="props"><dt>Employee</dt><dd>{e.employee_name}</dd><dt>Category</dt><dd>{e.category}</dd><dt>Description</dt><dd>{e.description}</dd><dt>Amount</dt><dd>{inr(e.amount)}</dd><dt>Spent on</dt><dd>{date(e.spent_on)}</dd><dt>Project</dt><dd>{e.code ?? "—"}</dd></dl>;
  } else if (a.entity_type === "document") {
    details = <p><a className="btn" href={`/documents/${a.entity_id}`}>Open document</a></p>;
  } else if (a.entity_type === "attendance_correction" || a.entity_type === "overtime_request") {
    const t = a.entity_type === "attendance_correction" ? "attendance_corrections" : "overtime_requests";
    const r = await one(`select * from ${t} where id=$1`, [a.entity_id]);
    details = <dl className="props">{Object.entries(r).filter(([k]) => ["work_date", "requested_check_in", "requested_check_out", "minutes", "reason"].includes(k)).map(([k, v]) => <Fragment key={k}><dt>{label(k)}</dt><dd>{String(v instanceof Date ? v.toLocaleString("en-GB", { timeZone: "Asia/Kolkata" }) : v)}</dd></Fragment>)}</dl>;
  }
  return <div className="content">
    <PageHead title={a.title} crumbs={[{ href: "/approvals", label: "Approvals" }]} meta={`${label(a.kind)} request`} />
    <div className="split">
      <Card title="Details">{details}</Card>
      <ApprovalPanel ctx={ctx} id={id} />
    </div>
  </div>;
}
