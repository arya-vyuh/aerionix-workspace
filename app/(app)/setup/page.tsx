import { notFound } from "next/navigation";
import { need, SP, usersOptions } from "@/lib/page";
import { q, one } from "@/lib/db";
import { isAdmin } from "@/lib/ctx";
import { PageHead, Card, Table } from "@/components/ui";
import { Form, ActionButton } from "@/components/client";
import { CsvImport, PolicyEditor } from "@/components/settings-client";
import { MODULES, MODULE_IMPACT } from "@/lib/catalog";
export const metadata = { title: "Set up your workspace" };

const STEPS = ["Company identity", "Branding", "Departments", "Modules", "People", "Reporting lines", "Approval thresholds", "Finish"];

/** First-run wizard. Every step saves immediately, so it can be left and resumed. */
export default async function Page({ searchParams }: { searchParams: SP }) {
  const ctx = await need();
  if (!isAdmin(ctx)) notFound();
  const sp = await searchParams;
  const c = await one(`select * from companies where id=$1`, [ctx.company.id]);
  const step = Math.min(STEPS.length - 1, Math.max(0, Number(sp.step ?? c.setup_step ?? 0)));
  const next = `/setup?step=${step + 1}`;
  const nav = <div className="btn-row" style={{ marginTop: 16 }}>
    {step > 0 && <a className="btn ghost" href={`/setup?step=${step - 1}`}>Back</a>}
    {step < STEPS.length - 1 && <a className="btn" href={next}>{step >= 2 ? "Continue" : "Skip"}</a>}
  </div>;
  let body: React.ReactNode = null;

  if (step === 0) body = <Card title="Who is the company?">
    <p className="muted" style={{ marginTop: 0 }}>The brand is what people see in the app. The legal entity is printed on purchase orders and invoices. Both can be changed later in Settings.</p>
    <Form action="/api/settings/company" method="PATCH" redirect={next} submitLabel="Save and continue" initial={c} extra={{ setup_step: 1 }}
      fields={[{ name: "brand_name", label: "Brand name", required: true }, { name: "legal_name", label: "Legal entity name", required: true }, { name: "legal_address", label: "Registered address", type: "textarea" }, [{ name: "gstin", label: "GSTIN" }, { name: "pan", label: "PAN" }],
        [{ name: "currency", label: "Currency", type: "select", required: true, options: [{ value: "INR", label: "INR (₹)" }] }, { name: "date_format", label: "Date format", type: "select", required: true, options: [{ value: "DD/MM/YYYY", label: "DD/MM/YYYY" }] }, { name: "timezone", label: "Time zone", type: "select", required: true, options: [{ value: "Asia/Kolkata", label: "Asia/Kolkata" }] }]]} />
  </Card>;

  if (step === 1) body = <Card title="Branding">
    <Form action="/api/settings/company" method="PATCH" redirect={next} submitLabel="Save and continue" initial={c} extra={{ setup_step: 2 }}
      fields={[{ name: "default_palette", label: "Default theme", type: "select", required: true, help: "People can choose their own theme later under My profile.",
        options: [{ value: "aerionix", label: "Aerionix (black, ivory, gold)" }, { value: "graphite", label: "Graphite (neutral + brand colour)" }, { value: "midnight", label: "Midnight (deep blue)" }, { value: "contrast", label: "High contrast" }] },
        { name: "brand_color", label: "Brand colour (used by the Graphite theme)", type: "color", help: "Text on it switches between black and white for contrast." }]} />
  </Card>;

  if (step === 2) {
    const depts = await q(`select d.*, u.name head from departments d left join users u on u.id=d.head_user_id where d.company_id=$1 order by name`, [ctx.company.id]);
    body = <div className="grid g2">
      <Card title={`Departments (${depts.length})`}>{depts.length === 0 ? <p className="muted">None yet.</p> : <Table head={["Name", "Head"]}>{depts.map((d) => <tr key={d.id}><td>{d.name}</td><td>{d.head ?? "—"}</td></tr>)}</Table>}</Card>
      <Card title="Add a department"><Form action="/api/settings/departments" resetOnSuccess submitLabel="Add" fields={[{ name: "name", label: "Name", required: true }, { name: "code", label: "Short code" }, { name: "head_user_id", label: "Head", type: "select", options: await usersOptions(ctx) }]} /></Card>
    </div>;
  }

  if (step === 3) {
    const rows = new Map((await q(`select module, enabled from company_modules where company_id=$1`, [ctx.company.id])).map((r) => [r.module, r.enabled]));
    body = <Card title="Choose modules"><p className="muted" style={{ marginTop: 0 }}>Turn off what you don't need yet. Nothing is deleted when a module is off.</p>
      <Table head={["Module", "What it covers", "Depends on", ""]}>{MODULES.map((m) => { const on = rows.get(m.key) !== false; return <tr key={m.key}><td><strong>{m.name}</strong></td><td>{m.description}</td><td>{m.dependsOn.map((d) => MODULES.find((x) => x.key === d)!.name).join(", ") || "—"}</td>
        <td>{on ? <ActionButton small url="/api/settings/modules" body={{ module: m.key, enabled: false }} label="Turn off" confirm={MODULE_IMPACT[m.key].join(" ")} done="Off." /> : <ActionButton small variant="primary" url="/api/settings/modules" body={{ module: m.key, enabled: true }} label="Turn on" done="On." />}</td></tr>; })}</Table></Card>;
  }

  if (step === 4) {
    const n = await one(`select count(*)::int n from users where company_id=$1`, [ctx.company.id]);
    body = <div className="grid g2">
      <Card title="Import people from CSV"><CsvImport /></Card>
      <Card title="Or invite one at a time"><p className="muted" style={{ marginTop: 0 }}>{n.n} people so far.</p><a className="btn" href="/settings/users">Open the invite form</a></Card>
    </div>;
  }

  if (step === 5) {
    const emps = await q(`select e.id, e.name, e.title, e.manager_id from employees e where e.company_id=$1 and e.employment_status<>'exited' order by e.name`, [ctx.company.id]);
    const opts = emps.map((e) => ({ value: e.id, label: e.name }));
    body = <Card title="Who reports to whom"><p className="muted" style={{ marginTop: 0 }}>Managers approve leave, expenses and attendance corrections for their reports.</p>
      <Table head={["Person", "Reports to"]}>{emps.map((e) => <tr key={e.id}><td>{e.name}<div className="subtle">{e.title}</div></td>
        <td><Form action={`/api/employees/${e.id}`} method="PATCH" submitLabel="Save" initial={{ manager_id: e.manager_id }} fields={[{ name: "manager_id", label: `Manager of ${e.name}`, type: "select", options: opts.filter((o) => o.value !== e.id) }]} /></td></tr>)}</Table></Card>;
  }

  if (step === 6) {
    const p = await q(`select s.* from approval_policy_steps s join approval_policies p on p.id=s.policy_id where p.company_id=$1 and p.kind='purchase' order by s.step_no`, [ctx.company.id]);
    const roles = (await q(`select key, name from roles where company_id=$1 order by name`, [ctx.company.id])).map((r) => ({ value: r.key, label: r.name }));
    body = <Card title="Purchase approval thresholds"><p className="muted" style={{ marginTop: 0 }}>The default: the department head approves every purchase, and Management also approves from ₹2,00,000. Leave, expense and document policies can be changed later under Settings, Approvals.</p>
      <PolicyEditor kind="purchase" roles={roles} users={await usersOptions(ctx)} initial={p.map((s) => ({ name: s.name, min_amount: Number(s.min_amount), approver_type: s.approver_type, approver_role_key: s.approver_role_key, approver_user_id: s.approver_user_id }))} /></Card>;
  }

  if (step === 7) body = <Card title="You're ready">
    <p>{c.setup_completed_at ? "Setup was completed. You can revisit any step." : "Finish to remove the setup banner. Everything stays editable in Settings."}</p>
    {!c.setup_completed_at && <Form action="/api/settings/company" method="PATCH" redirect="/" submitLabel="Finish setup" extra={{ setup_complete: true, setup_step: 7 }} fields={[]} />}
  </Card>;

  return <div className="content">
    <PageHead title="Set up your workspace" meta="About 15 to 30 minutes. Each step saves as you go." />
    <nav aria-label="Setup steps"><ol className="wizard-steps">{STEPS.map((s, i) => <li key={s} aria-current={i === step ? "step" : undefined} className={i < step ? "done" : undefined}><a href={`/setup?step=${i}`} style={{ color: "inherit", textDecoration: "none" }}>{i + 1}. {s}</a></li>)}</ol></nav>
    {body}
    {nav}
  </div>;
}
