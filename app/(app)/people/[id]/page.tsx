import { notFound } from "next/navigation";
import { need, needModule, deptOptions, SP } from "@/lib/page";
import { q, one } from "@/lib/db";
import { can, employeeInScope, isAdmin } from "@/lib/ctx";
import { audit } from "@/lib/api";
import { redactEmployee } from "@/lib/services/people";
import { docScopeSql } from "@/lib/services/documents";
import { PageHead, Status, Card, Tabs, Table } from "@/components/ui";
import { Form, ActionButton } from "@/components/client";
import { date, inr, initials, label } from "@/lib/format";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const ctx = await need(); needModule(ctx, "people");
  const { id } = await params; const sp = await searchParams;
  const raw = await one(`select e.*, d.name dept, m.name manager_name, m.id mid, s.name shift_name from employees e left join departments d on d.id=e.department_id left join employees m on m.id=e.manager_id left join shifts s on s.id=e.shift_id where e.id=$1 and e.company_id=$2`, [id, ctx.company.id]).catch(() => null);
  if (!raw || !(ctx.employee?.id === id || (can(ctx, "employees.read") && employeeInScope(ctx, "employees.read", raw)))) notFound();
  const e = redactEmployee(ctx, raw);
  if (e._access.sensitive && !e._access.self) await audit(undefined as any, ctx, "employee", id, "read_sensitive");
  const tab = sp.tab ?? "profile";
  const hrConf = can(ctx, "hr.confidential") && employeeInScope(ctx, "hr.confidential", raw);
  const canManage = can(ctx, "employees.manage") && employeeInScope(ctx, "employees.manage", raw);
  const reports = await q(`select id, name, title from employees where manager_id=$1 order by name`, [id]);
  const base = `/people/${id}`;
  const tabs = [{ href: `${base}?tab=profile`, label: "Profile" }];
  if (ctx.modules.has("hr") && (e._access.self || hrConf || ctx.teamEmployeeIds.includes(id))) tabs.push({ href: `${base}?tab=leave`, label: "Leave" });
  if (e._access.self || hrConf) tabs.push({ href: `${base}?tab=documents`, label: "Private documents" });
  if (hrConf) tabs.push({ href: `${base}?tab=performance`, label: "Performance (confidential)" });
  if (e._access.self || canManage) tabs.push({ href: `${base}?tab=onboarding`, label: "Checklists" });
  if (canManage) tabs.push({ href: `${base}?tab=edit`, label: "Edit" });
  if (!tabs.some((t) => t.href === `${base}?tab=${tab}`)) notFound();
  return <div className="content">
    <PageHead title={<span className="btn-row"><span className="avatar" style={{ width: 40, height: 40, fontSize: 15 }} aria-hidden="true">{initials(e.name)}</span>{e.name}</span>} crumbs={[{ href: "/people", label: "People" }]}
      meta={<span className="btn-row"><span>{e.title}{raw.dept ? ` · ${raw.dept}` : ""}</span><Status s={e.employment_status} /></span>}
      actions={e._access.self ? <a className="btn" href="/me">Edit my details</a> : undefined} />
    <Tabs items={tabs} current={`${base}?tab=${tab}`} />
    {tab === "profile" && <div className="grid g2">
      <Card title="Work"><dl className="props"><dt>Employee ID</dt><dd>{e.employee_code}</dd><dt>Work email</dt><dd>{e.work_email ?? "—"}</dd><dt>Phone</dt><dd>{e.phone ?? "—"}</dd>
        <dt>Reports to</dt><dd>{raw.mid ? <a className="link" href={`/people/${raw.mid}`}>{raw.manager_name}</a> : "—"}</dd><dt>Department</dt><dd>{raw.dept ?? "—"}</dd>
        <dt>Type</dt><dd>{label(e.employment_type)}</dd><dt>Started</dt><dd>{date(e.start_date)}</dd><dt>Location</dt><dd>{e.location ?? "—"}</dd><dt>Shift</dt><dd>{raw.shift_name ?? "—"}</dd>
        <dt>Skills</dt><dd>{(e.skills ?? []).join(", ") || "—"}</dd></dl>
        {reports.length > 0 && <><h3 style={{ marginTop: 12 }}>Direct reports</h3><ul className="feed">{reports.map((r) => <li key={r.id}><a href={`/people/${r.id}`}>{r.name}</a> <span className="subtle">{r.title}</span></li>)}</ul></>}</Card>
      <div className="stack">
        {e._access.personal ? <Card title="Personal"><dl className="props"><dt>Personal email</dt><dd>{e.personal_email ?? "—"}</dd><dt>Personal phone</dt><dd>{e.personal_phone ?? "—"}</dd><dt>Address</dt><dd>{e.address ?? "—"}</dd><dt>Emergency contact</dt><dd>{e.emergency_contact ?? "—"}</dd></dl></Card>
          : <Card title="Personal"><p className="subtle">Personal details are visible only to {e.name.split(" ")[0]} and HR.</p></Card>}
        {e._access.sensitive ? <Card title="Sensitive (restricted)"><dl className="props"><dt>Date of birth</dt><dd>{date(e.date_of_birth)}</dd><dt>PAN</dt><dd>{e.pan ?? "—"}</dd><dt>Bank account</dt><dd>{e.bank_account ?? "—"}</dd><dt>IFSC</dt><dd>{e.ifsc ?? "—"}</dd><dt>Annual CTC</dt><dd>{inr(e.annual_ctc, { decimals: 0 })}</dd></dl>
          {!e._access.self && <p className="subtle" style={{ marginTop: 8 }}>Your view of this section was recorded in the audit log.</p>}</Card> : null}
        {!raw.user_id && (isAdmin(ctx) || can(ctx, "users.manage")) && <Card title="Sign-in access">
          <p className="muted" style={{ marginTop: 0 }}>{e.name} has no sign-in yet. Inviting links this employee record to a new account, so nothing is entered twice.</p>
          <Form action="/api/settings/users" extra={{ employee_id: id, name: raw.name, roles: [] }} submitLabel="Send invite" successMessage="Invited." resultField={process.env.SMTP_URL ? undefined : "invite_link"} resultLabel="Invite link"
            initial={{ email: raw.work_email ?? raw.personal_email ?? "" }} fields={[{ name: "email", label: "Sign-in email", type: "email", required: true }]} />
        </Card>}
      </div></div>}
    {tab === "leave" && <LeaveTab id={id} />}
    {tab === "documents" && <DocsTab id={id} ctx={ctx} hr={hrConf} />}
    {tab === "performance" && hrConf && <PerfTab id={id} ctx={ctx} />}
    {tab === "onboarding" && <ChecklistTab id={id} canManage={canManage} />}
    {tab === "edit" && canManage && <Card><Form action={`/api/employees/${id}`} method="PATCH" submitLabel="Save employee"
      initial={{ ...Object.fromEntries(Object.entries(e).map(([k, v]) => [k, v ?? ""])), skills: (e.skills ?? []).join(", ") }}
      fields={[[{ name: "name", label: "Name", required: true }, { name: "title", label: "Job title" }, { name: "work_email", label: "Work email", type: "email" }, { name: "phone", label: "Phone" }],
        [{ name: "department_id", label: "Department", type: "select", options: await deptOptions(ctx) }, { name: "manager_id", label: "Reports to", type: "select", options: (await q(`select id, name from employees where company_id=$1 and id<>$2 order by name`, [ctx.company.id, id])).map((x) => ({ value: x.id, label: x.name })) },
          { name: "employment_status", label: "Status", type: "select", required: true, options: ["onboarding", "active", "on_leave", "notice", "exited"].map((s) => ({ value: s, label: label(s) })) }, { name: "employment_type", label: "Type", type: "select", required: true, options: ["full_time", "part_time", "contract", "intern"].map((s) => ({ value: s, label: label(s) })) }],
        [{ name: "start_date", label: "Start date", type: "date" }, { name: "location", label: "Location" }, { name: "shift_id", label: "Shift", type: "select", options: (await q(`select id, name from shifts where company_id=$1`, [ctx.company.id])).map((x) => ({ value: x.id, label: x.name })) }],
        { name: "skills", label: "Skills", type: "tags" },
        ...(e._access.sensitive ? [[{ name: "date_of_birth", label: "Date of birth", type: "date" as const }, { name: "pan", label: "PAN" }, { name: "bank_account", label: "Bank account" }, { name: "ifsc", label: "IFSC" }, { name: "annual_ctc", label: "Annual CTC (₹)", type: "number" as const }, { name: "end_date", label: "Last working day", type: "date" as const }]] : [])]} /></Card>}
  </div>;
}

async function LeaveTab({ id }: { id: string }) {
  const bal = await q(`select t.name, b.entitled, b.used from leave_balances b join leave_types t on t.id=b.leave_type_id where b.employee_id=$1 and b.year=extract(year from now())::int order by t.name`, [id]);
  const reqs = await q(`select l.id, l.start_date, l.end_date, l.days, l.status, t.name from leave_requests l join leave_types t on t.id=l.leave_type_id where l.employee_id=$1 order by l.start_date desc limit 20`, [id]);
  return <div className="grid g2"><Card title="Balances this year"><Table head={["Type", "#Entitled", "#Used", "#Left"]}>{bal.map((b) => <tr key={b.name}><td>{b.name}</td><td className="num">{b.entitled}</td><td className="num">{b.used}</td><td className="num">{Number(b.entitled) - Number(b.used)}</td></tr>)}</Table></Card>
    <Card title="Requests"><ul className="feed">{reqs.map((r) => <li key={r.id}><a href={`/people/leave/${r.id}`}>{r.name}</a> · {date(r.start_date)}–{date(r.end_date)} ({r.days}d) <Status s={r.status} /></li>)}</ul></Card></div>;
}
async function DocsTab({ id, ctx, hr }: { id: string; ctx: any; hr: boolean }) {
  const params: unknown[] = [ctx.company.id, id];
  const docs = await q(`select d.*, u.name owner_name from documents d join folders f on f.id=d.folder_id left join users u on u.id=d.owner_id where d.company_id=$1 and f.kind='employee' and f.employee_id=$2 and ${docScopeSql(ctx, params)} order by d.updated_at desc`, params);
  const folder = await one(`select id from folders where kind='employee' and employee_id=$1`, [id]);
  return <Card title="Private employee documents" actions={hr ? <a className="btn" href={`/documents?upload=1&employee=${id}`}>Upload</a> : undefined}>
    <p className="subtle">Visible only to the employee and HR with confidential access. Every download is logged.</p>
    {docs.length === 0 ? <p className="muted">No documents.</p> : <Table head={["Document", "Uploaded by", "Version", "Updated"]}>{docs.map((d) => <tr key={d.id}><td><a className="row-link" href={`/documents/${d.id}`}>{d.title}</a></td><td>{d.owner_name}</td><td>v{d.current_version}</td><td>{date(d.updated_at)}</td></tr>)}</Table>}
    {!folder && hr && <p className="subtle">A private folder is created on first upload.</p>}</Card>;
}
async function PerfTab({ id, ctx }: { id: string; ctx: any }) {
  const rows = await q(`select r.*, u.name reviewer from performance_reviews r left join users u on u.id=r.reviewer_id where r.employee_id=$1 order by r.created_at desc`, [id]);
  await audit(undefined as any, ctx, "performance_review", id, "read");
  return <Card title="Performance records (confidential)">{rows.length === 0 ? <p className="muted">No records.</p> : rows.map((r) => <div key={r.id} style={{ marginBottom: 12 }}><h3>{r.period} · {r.outcome}</h3><p className="subtle">Reviewer: {r.reviewer}</p><p><strong>Goals:</strong> {r.goals}</p><p>{r.summary}</p></div>)}</Card>;
}
async function ChecklistTab({ id, canManage }: { id: string; canManage: boolean }) {
  const lists = await q(`select c.*, (select json_agg(i order by i.position) from checklist_items i where i.checklist_id=c.id) items from checklists c where c.employee_id=$1 order by c.created_at`, [id]);
  if (!lists.length) return <Card><p className="muted">No onboarding or offboarding checklist.</p></Card>;
  return <>{lists.map((l) => <Card key={l.id} title={`${label(l.kind)} checklist`}><ul className="feed">{(l.items ?? []).map((i: any) => <li key={i.id} className="btn-row" style={{ justifyContent: "space-between" }}>
    <span>{i.done_at ? "✓ " : "○ "}{i.title}</span>{canManage && <ActionButton url="/api/checklist-items" body={{ id: i.id, done: !i.done_at }} label={i.done_at ? "Undo" : "Mark done"} small />}</li>)}</ul></Card>)}</>;
}
