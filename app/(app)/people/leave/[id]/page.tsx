import { notFound } from "next/navigation";
import { need, needModule } from "@/lib/page";
import { one } from "@/lib/db";
import { can, employeeInScope } from "@/lib/ctx";
import { canSeeLeaveReason } from "@/lib/services/people";
import { PageHead, Card, Status } from "@/components/ui";
import { ApprovalPanel } from "@/components/approval-panel";
import { date } from "@/lib/format";
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await need(); needModule(ctx, "hr");
  const { id } = await params;
  const lr = await one(`select l.*, e.name employee_name, e.department_id, t.name type_name from leave_requests l join employees e on e.id=l.employee_id join leave_types t on t.id=l.leave_type_id where l.id=$1 and l.company_id=$2`, [id, ctx.company.id]).catch(() => null);
  if (!lr) notFound();
  const reasonOk = await canSeeLeaveReason(ctx, lr);
  const visible = reasonOk || (can(ctx, "employees.read") && employeeInScope(ctx, "employees.read", { id: lr.employee_id, department_id: lr.department_id })) || ctx.employee?.department_id === lr.department_id;
  if (!visible) notFound();
  return <div className="content">
    <PageHead title={`${lr.type_name}: ${lr.employee_name}`} crumbs={[{ href: "/people/leave", label: "Leave" }]} meta={<Status s={lr.status} />} />
    <div className="split"><Card title="Request"><dl className="props"><dt>Dates</dt><dd>{date(lr.start_date)} to {date(lr.end_date)}{lr.half_day ? " (half day)" : ""}</dd><dt>Working days</dt><dd>{lr.days}</dd>
      <dt>Reason</dt><dd>{reasonOk ? (lr.reason ?? "—") : <span className="subtle">Private</span>}</dd><dt>Balance applied</dt><dd>{lr.balance_applied ? "Yes (once)" : "Not yet"}</dd></dl></Card>
      {reasonOk ? <ApprovalPanel ctx={ctx} id={lr.approval_request_id} /> : <Card title="Approval"><Status s={lr.status} /></Card>}</div>
  </div>;
}
