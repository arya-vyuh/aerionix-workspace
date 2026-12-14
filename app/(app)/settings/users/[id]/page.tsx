import { notFound } from "next/navigation";
import { need, deptOptions } from "@/lib/page";
import { q, one } from "@/lib/db";
import { PageHead, Card, Status, Table } from "@/components/ui";
import { Form, ActionButton } from "@/components/client";
import { SettingsTabs, requireSetting } from "../../tabs";
import { dateTime, label } from "@/lib/format";
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await need(); requireSetting(ctx, "users.manage");
  const { id } = await params;
  const u = await one(`select u.*, e.id employee_id from users u left join employees e on e.user_id=u.id where u.id=$1 and u.company_id=$2`, [id, ctx.company.id]).catch(() => null);
  if (!u) notFound();
  const assigned = await q(`select ur.*, r.name role_name, r.key role_key, coalesce(d.name, p.code) scope_name from user_roles ur join roles r on r.id=ur.role_id left join departments d on d.id=ur.scope_id left join projects p on p.id=ur.scope_id where ur.user_id=$1 order by r.name`, [id]);
  const roles = (await q(`select key, name from roles where company_id=$1 order by name`, [ctx.company.id])).map((r) => ({ value: r.key, label: r.name }));
  const projects = (await q(`select id, code, name from projects where company_id=$1 and status not in ('cancelled') order by code`, [ctx.company.id])).map((p) => ({ value: p.id, label: `${p.code} ${p.name}` }));
  const depts = await deptOptions(ctx);
  const sessions = await q(`select * from sessions where user_id=$1 and revoked_at is null and expires_at>now() order by last_seen_at desc`, [id]);
  const log = await q(`select a.*, x.name actor from audit_log a left join users x on x.id=a.actor_id where a.company_id=$1 and a.entity_type='user' and a.entity_id=$2 order by a.at desc limit 20`, [ctx.company.id, id]);
  return <div className="content">
    <PageHead title={u.name} crumbs={[{ href: "/settings/users", label: "Users" }]} meta={<>{u.email} · MFA {u.mfa_enabled ? "on" : "off"}{u.employee_id && <> · <a className="link" href={`/people/${u.employee_id}`}>Employee profile</a></>}</>} actions={<Status s={u.status} />} />
    <SettingsTabs ctx={ctx} current="/settings/users" />
    <div className="split">
      <div className="stack">
        <Card title="Roles and scopes">
          <p className="muted" style={{ marginTop: 0 }}>A person can hold several roles. Each role applies to a scope: the whole company, one department, one project, their team or only themselves.</p>
          <Table head={["Role", "Scope", ""]}>
            {assigned.map((a) => <tr key={a.id}><td>{a.role_name}</td><td>{label(a.scope_type)}{a.scope_name ? `: ${a.scope_name}` : ""}</td>
              <td><ActionButton url={`/api/settings/users/${id}`} body={{ action: "remove_role", assignment_id: a.id }} label="Remove" small variant="ghost" confirm={`Remove ${a.role_name} from ${u.name}?`} done="Removed." /></td></tr>)}
          </Table>
          <h3>Add a role</h3>
          <Form action={`/api/settings/users/${id}`} extra={{ action: "add_role" }} submitLabel="Add role" resetOnSuccess successMessage="Role added."
            fields={[[{ name: "role_key", label: "Role", type: "select", required: true, options: roles }, { name: "scope_type", label: "Scope", type: "select", required: true, options: ["company", "department", "project", "team", "self"].map((s) => ({ value: s, label: label(s) })) }],
              { name: "scope_id", label: "Department or project (for those scopes)", type: "select", options: [...depts.map((d) => ({ value: d.value, label: `Department: ${d.label}` })), ...projects.map((p) => ({ value: p.value, label: `Project: ${p.label}` }))] }]} />
        </Card>
        <Card title="Recent changes">{log.length === 0 ? <p className="muted">No changes recorded.</p> :
          <ul className="feed">{log.map((l) => <li key={l.id}><strong>{label(l.action)}</strong> by {l.actor ?? "system"}<br /><span className="subtle">{dateTime(l.at)}</span></li>)}</ul>}</Card>
      </div>
      <div className="stack">
        <Card title="Access">
          <p>{sessions.length} active session(s).</p>
          <div className="btn-row">
            <ActionButton url={`/api/settings/users/${id}`} body={{ action: "revoke_sessions" }} label="Sign out everywhere" confirm={`End all of ${u.name}'s sessions now?`} done="Sessions revoked." />
            {u.status !== "disabled" ? <ActionButton url={`/api/settings/users/${id}`} body={{ action: "disable" }} label="Disable user" variant="danger" confirm={`Disable ${u.name}? They are signed out immediately. Their records and history are kept.`} done="Disabled." />
              : <ActionButton url={`/api/settings/users/${id}`} body={{ action: "enable" }} label="Re-enable user" variant="primary" done="Enabled." />}
          </div>
        </Card>
      </div>
    </div>
  </div>;
}
