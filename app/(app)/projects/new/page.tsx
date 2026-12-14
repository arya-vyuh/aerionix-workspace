import { need, needModule, usersOptions, deptOptions } from "@/lib/page";
import { can, scopeOf } from "@/lib/ctx";
import { Forbidden, PageHead } from "@/components/ui";
import { Form } from "@/components/client";
export const metadata = { title: "New project" };
export default async function Page() {
  const ctx = await need(); needModule(ctx, "projects");
  if (!can(ctx, "projects.manage")) return <Forbidden what="creating projects" />;
  const s = scopeOf(ctx, "projects.manage");
  const depts = (await deptOptions(ctx)).filter((d) => s.all || s.departments.includes(d.value));
  return <div className="content" style={{ maxWidth: 760 }}>
    <PageHead title="New project" crumbs={[{ href: "/projects", label: "Projects" }]} />
    <div className="card"><Form action="/api/projects" redirect="/projects/{id}" submitLabel="Create project" cancelHref="/projects"
      initial={{ owner_id: ctx.user.id, department_id: s.all ? "" : depts[0]?.value }}
      fields={[{ name: "name", label: "Project name", required: true },
        [{ name: "code", label: "Code", help: "Leave blank to auto-number" }, { name: "owner_id", label: "Owner", type: "select", options: await usersOptions(ctx), required: true }, { name: "department_id", label: "Department", type: "select", options: depts, required: !s.all }],
        [{ name: "start_date", label: "Start", type: "date" }, { name: "due_date", label: "Deadline", type: "date" }, { name: "budget", label: "Budget (₹, before GST)", type: "number", step: "1" }],
        { name: "description", label: "Description", type: "textarea" }]} /></div>
  </div>;
}
