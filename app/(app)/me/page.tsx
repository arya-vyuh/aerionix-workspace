import { need, usersOptions } from "@/lib/page";
import { q, one } from "@/lib/db";
import { PageHead, Card, Table } from "@/components/ui";
import { Form, ThemePicker } from "@/components/client";
import { MfaSetup, RevokeSession } from "@/components/me-client";
import { date, dateTime, rel, label, todayIST } from "@/lib/format";
export const metadata = { title: "My profile" };
export default async function Page() {
  const ctx = await need();
  const emp = ctx.employee ? await one(`select e.*, d.name dept, m.name manager from employees e left join departments d on d.id=e.department_id left join employees m on m.id=e.manager_id where e.id=$1`, [ctx.employee.id]) : null;
  const roles = await q(`select r.name, ur.scope_type, coalesce(d.name, p.code) scope_name from user_roles ur join roles r on r.id=ur.role_id left join departments d on d.id=ur.scope_id left join projects p on p.id=ur.scope_id where ur.user_id=$1 order by r.name`, [ctx.user.id]);
  const sessions = await q(`select id, created_at, last_seen_at, expires_at, ip, user_agent, id=$2 as current from sessions where user_id=$1 and revoked_at is null and expires_at>now() order by last_seen_at desc`, [ctx.user.id, ctx.sessionId]);
  const dels = await q(`select d.*, t.name to_name from delegations d join users t on t.id=d.to_user_id where d.from_user_id=$1 and d.ends_on>=current_date order by d.starts_on`, [ctx.user.id]);
  const users = (await usersOptions(ctx)).filter((u) => u.value !== ctx.user.id);
  const browser = (ua: string | null) => !ua ? "Unknown device" : /Mobile/.test(ua) ? "Mobile browser" : /Chrome/.test(ua) ? "Chrome" : /Firefox/.test(ua) ? "Firefox" : /Safari/.test(ua) ? "Safari" : ua.slice(0, 40);
  return <div className="content">
    <PageHead title="My profile" meta={<>{ctx.user.email}{emp && <> · {emp.title ?? "No title"} · {emp.dept ?? "No department"}{emp.manager && ` · reports to ${emp.manager}`}</>}</>}
      actions={emp ? <a className="btn" href={`/people/${emp.id}`}>View my employee record</a> : undefined} />
    <div className="split">
      <div className="stack">
        {emp && <Card title="Personal details">
          <p className="muted" style={{ marginTop: 0 }}>You can change these yourself. Job, salary and bank details are maintained by HR.</p>
          <Form action="/api/me" method="PATCH" initial={emp} fields={[[{ name: "personal_email", label: "Personal email", type: "email" }, { name: "personal_phone", label: "Personal phone" }],
            { name: "address", label: "Address", type: "textarea", full: true }, { name: "emergency_contact", label: "Emergency contact", full: true }, { name: "skills", label: "Skills", type: "tags", full: true }, { name: "bio", label: "About me", type: "textarea", full: true }]} />
        </Card>}
        <Card title="Signed-in sessions" actions={sessions.length > 1 ? <RevokeSession all /> : undefined}>
          <Table head={["Device", "Signed in", "Last active", "Expires", ""]}>
            {sessions.map((s) => <tr key={s.id}><td>{browser(s.user_agent)}{s.ip && <div className="subtle">{s.ip}</div>}</td><td>{dateTime(s.created_at)}</td><td>{rel(s.last_seen_at)}</td><td>{dateTime(s.expires_at)}</td>
              <td>{s.current ? <span className="badge info">This session</span> : <RevokeSession id={s.id} />}</td></tr>)}
          </Table>
          <p className="subtle">Sessions end after {process.env.SESSION_TTL_HOURS ?? 12} hours without activity.</p>
        </Card>
      </div>
      <div className="stack">
        <Card title="Appearance"><ThemePicker inline mode={ctx.user.theme} palette={ctx.user.palette} companyDefault={ctx.company.default_palette} /></Card>
        <Card title="Two-step sign-in"><p style={{ marginTop: 0 }}>{ctx.user.mfaEnabled ? "On. A code from your authenticator app is required at each sign-in." : "Off. Turn it on to protect your account with a code from an authenticator app."}</p><MfaSetup enabled={!!ctx.user.mfaEnabled} /></Card>
        <Card title="My roles">{roles.map((r, i) => <div key={i}>{r.name} <span className="subtle">({label(r.scope_type)}{r.scope_name ? `: ${r.scope_name}` : ""})</span></div>)}</Card>
        <Card title="Delegate my approvals">
          {dels.length > 0 && <ul className="feed">{dels.map((d) => <li key={d.id}>{d.to_name}, {date(d.starts_on)} to {date(d.ends_on)}</li>)}</ul>}
          <Form action="/api/settings/delegations" resetOnSuccess submitLabel="Delegate" successMessage="Delegated. They can approve on your behalf in that period." initial={{ starts_on: todayIST() }}
            fields={[{ name: "to_user_id", label: "Delegate to", type: "select", required: true, options: users }, [{ name: "starts_on", label: "From", type: "date", required: true }, { name: "ends_on", label: "Until", type: "date", required: true }], { name: "note", label: "Note" }]} />
        </Card>
      </div>
    </div>
  </div>;
}
