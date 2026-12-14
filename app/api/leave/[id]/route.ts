import { api, notFound } from "@/lib/api";
import { one } from "@/lib/db";
import { can, employeeInScope } from "@/lib/ctx";
import { canSeeLeaveReason } from "@/lib/services/people";
/** Leave detail. The reason is returned only to the employee, their approvers and authorised HR. */
export const GET = api<{ id: string }>(async (ctx, _req, { id }) => {
  const lr = await one(`select l.*, e.name employee_name, e.department_id, t.name type_name from leave_requests l join employees e on e.id=l.employee_id join leave_types t on t.id=l.leave_type_id where l.id=$1 and l.company_id=$2`, [id, ctx.company.id]);
  if (!lr) throw notFound("Leave request");
  const reasonOk = await canSeeLeaveReason(ctx, lr);
  const visible = reasonOk || (can(ctx, "employees.read") && employeeInScope(ctx, "employees.read", { id: lr.employee_id, department_id: lr.department_id })) || ctx.employee?.department_id === lr.department_id;
  if (!visible) throw notFound("Leave request");
  if (!reasonOk) delete lr.reason;
  return lr;
}, { module: "hr" });
