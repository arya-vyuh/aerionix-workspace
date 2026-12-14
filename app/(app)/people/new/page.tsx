import { need, needModule, deptOptions } from "@/lib/page";
import { q } from "@/lib/db";
import { can } from "@/lib/ctx";
import { Forbidden, PageHead } from "@/components/ui";
import { Form } from "@/components/client";
export const metadata = { title: "Add employee" };
export default async function Page() {
  const ctx = await need(); needModule(ctx, "people");
  if (!can(ctx, "employees.manage")) return <Forbidden what="adding employees" />;
  const emps = (await q(`select id, name from employees where company_id=$1 and employment_status<>'exited' order by name`, [ctx.company.id])).map((e) => ({ value: e.id, label: e.name }));
  return <div className="content" style={{ maxWidth: 760 }}>
    <PageHead title="Add employee" crumbs={[{ href: "/people", label: "People" }]} meta="To give them a login, invite them from Settings → Users instead; that creates the employee record too." />
    <div className="card"><Form action="/api/employees" redirect="/people/{id}" submitLabel="Add employee" initial={{ employment_status: "onboarding", employment_type: "full_time" }}
      fields={[[{ name: "name", label: "Full name", required: true }, { name: "title", label: "Job title" }], [{ name: "work_email", label: "Work email", type: "email" }, { name: "phone", label: "Phone" }],
        [{ name: "department_id", label: "Department", type: "select", options: await deptOptions(ctx) }, { name: "manager_id", label: "Reports to", type: "select", options: emps }, { name: "start_date", label: "Start date", type: "date" }],
        [{ name: "employment_status", label: "Status", type: "select", required: true, options: [{ value: "onboarding", label: "Onboarding" }, { value: "active", label: "Active" }] }, { name: "employment_type", label: "Type", type: "select", required: true, options: [{ value: "full_time", label: "Full time" }, { value: "part_time", label: "Part time" }, { value: "contract", label: "Contract" }, { value: "intern", label: "Intern" }] }],
        { name: "skills", label: "Skills", type: "tags" }]} /></div>
  </div>;
}
