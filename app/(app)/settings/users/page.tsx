import { need, deptOptions, SP } from "@/lib/page";
import { q } from "@/lib/db";
import { PageHead, Card, Status, Table } from "@/components/ui";
import { Form, FilterBar } from "@/components/client";
import { SettingsTabs, requireSetting } from "../tabs";
import { rel } from "@/lib/format";
export const metadata = { title: "Users" };
export default async function Page({ searchParams }: { searchParams: SP }) {
  const ctx = await need(); requireSetting(ctx, "users.manage");
  const sp = await searchParams;
  const params: unknown[] = [ctx.company.id]; let where = "u.company_id=$1";
  if (sp.q) { params.push(`%${sp.q}%`); where += ` and (u.name ilike $${params.length} or u.email ilike $${params.length})`; }
  if (sp.status) { params.push(sp.status); where += ` and u.status=$${params.length}`; }
  const users = await q(`select u.id, u.name, u.email, u.status, u.mfa_enabled, u.last_login_at, d.name dept,
      (select string_agg(r.name || case when ur.scope_type in ('department','project') then ' (' || coalesce((select name from departments where id=ur.scope_id), (select code from projects where id=ur.scope_id), ur.scope_type) || ')' else '' end, ', ' order by r.name)
         from user_roles ur join roles r on r.id=ur.role_id where ur.user_id=u.id) roles
      from users u left join employees e on e.user_id=u.id left join departments d on d.id=e.department_id where ${where} order by u.status, u.name`, params);
  const roles = (await q(`select key, name from roles where company_id=$1 and key<>'employee' order by name`, [ctx.company.id])).map((r) => ({ value: r.key, label: r.name }));
  const managers = (await q(`select e.id, e.name from employees e where e.company_id=$1 and e.employment_status<>'exited' order by e.name`, [ctx.company.id])).map((e) => ({ value: e.id, label: e.name }));
  const emailOn = !!process.env.SMTP_URL;
  return <div className="content">
    <PageHead title="Users" meta={`${users.filter((u) => u.status === "active").length} active, ${users.filter((u) => u.status === "invited").length} invited`} actions={<a className="btn" href="/settings/import">Import from CSV</a>} />
    <SettingsTabs ctx={ctx} current="/settings/users" />
    <div className="split">
      <div className="stack">
        <FilterBar values={sp as any} fields={[{ name: "q", label: "Search name or email" }, { name: "status", label: "Status", options: [{ value: "active", label: "Active" }, { value: "invited", label: "Invited" }, { value: "disabled", label: "Disabled" }] }]} />
        <Table head={["Name", "Department", "Roles", "MFA", "Last sign-in", "Status"]}>
          {users.map((u) => <tr key={u.id}><td><a className="row-link" href={`/settings/users/${u.id}`}>{u.name}</a><div className="subtle">{u.email}</div></td><td>{u.dept ?? "—"}</td><td>{u.roles ?? "—"}</td>
            <td>{u.mfa_enabled ? <Status s="ok" text="On" /> : <Status s="draft" text="Off" />}</td><td>{u.last_login_at ? rel(u.last_login_at) : "Never"}</td><td><Status s={u.status} /></td></tr>)}
        </Table>
      </div>
      <Card title="Invite a person">
        {!emailOn && <p className="alert warn">Email isn't configured, so the invitation can't be emailed. The one-time link is shown after you invite; share it with the person directly. It expires in 7 days.</p>}
        <Form action="/api/settings/users" submitLabel="Send invite" resetOnSuccess successMessage="Invited." resultField={emailOn ? undefined : "invite_link"} resultLabel="Invite link"
          initial={{ roles: [] }}
          fields={[{ name: "name", label: "Full name", required: true }, { name: "email", label: "Work email", type: "email", required: true }, { name: "title", label: "Job title" },
            { name: "department_id", label: "Department", type: "select", options: await deptOptions(ctx) }, { name: "manager_id", label: "Reports to", type: "select", options: managers },
            { name: "roles", label: "Extra roles", type: "tags", help: `Everyone gets Employee. Add keys separated by commas: ${roles.map((r) => r.value).join(", ")}.` },
            { name: "start_date", label: "Start date", type: "date" }]} />
      </Card>
    </div>
  </div>;
}
