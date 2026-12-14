import { need, needModule } from "@/lib/page";
import { q } from "@/lib/db";
import { PageHead } from "@/components/ui";
import { Form } from "@/components/client";
export const metadata = { title: "Request leave" };
export default async function Page() {
  const ctx = await need(); needModule(ctx, "hr");
  if (!ctx.employee) return <div className="content"><div className="alert warn">Your account isn't linked to an employee record, so leave can't be requested. Ask HR to link it.</div></div>;
  const types = await q(`select t.id, t.name, b.entitled, b.used from leave_types t left join leave_balances b on b.leave_type_id=t.id and b.employee_id=$2 and b.year=extract(year from now())::int where t.company_id=$1 order by t.name`, [ctx.company.id, ctx.employee.id]);
  return <div className="content" style={{ maxWidth: 640 }}>
    <PageHead title="Request leave" crumbs={[{ href: "/people/leave", label: "Leave" }]} meta="Sundays and company holidays aren't counted. Your manager approves it in their Approvals inbox." />
    <div className="card"><Form action="/api/leave" redirect="/people/leave/{id}" submitLabel="Submit request"
      fields={[{ name: "leave_type_id", label: "Leave type", type: "select", required: true, options: types.map((t) => ({ value: t.id, label: t.entitled != null && Number(t.entitled) > 0 ? `${t.name} (${Number(t.entitled) - Number(t.used)} left)` : t.name })) },
        [{ name: "start_date", label: "From", type: "date", required: true }, { name: "end_date", label: "To", type: "date", required: true }], { name: "half_day", label: "Half day", type: "checkbox" },
        { name: "reason", label: "Reason (private: only you, your approvers and HR can see it)", type: "textarea" }]} /></div>
  </div>;
}
