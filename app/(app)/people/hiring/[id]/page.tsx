import { notFound } from "next/navigation";
import { need, needModule, deptOptions } from "@/lib/page";
import { one, q } from "@/lib/db";
import { can } from "@/lib/ctx";
import { PageHead, Card, Status } from "@/components/ui";
import { Form } from "@/components/client";
import { date, dateTime, inr, label } from "@/lib/format";
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await need(); needModule(ctx, "hr");
  const { id } = await params;
  const c = await one(`select c.*, o.title opening, o.department_id odept from candidates c left join job_openings o on o.id=c.opening_id where c.id=$1 and c.company_id=$2`, [id, ctx.company.id]).catch(() => null);
  const interviewer = c ? await one(`select 1 from interviews where candidate_id=$1 and interviewer_id=$2`, [id, ctx.user.id]) : null;
  if (!c || !(can(ctx, "hr.recruit") || interviewer)) notFound();
  const interviews = await q(`select i.*, u.name interviewer from interviews i left join users u on u.id=i.interviewer_id where candidate_id=$1 order by scheduled_at`, [id]);
  const emps = (await q(`select id, name from employees where company_id=$1 and employment_status<>'exited' order by name`, [ctx.company.id])).map((e) => ({ value: e.id, label: e.name }));
  return <div className="content">
    <PageHead title={c.name} crumbs={[{ href: "/people/hiring", label: "Hiring" }]} meta={<span className="btn-row"><Status s={c.stage} /><span>{c.opening ?? "General application"}</span></span>}
      actions={c.employee_id ? <a className="btn primary" href={`/people/${c.employee_id}`}>Open employee record</a> : undefined} />
    <div className="split"><div className="stack">
      <Card title="Candidate"><dl className="props"><dt>Email</dt><dd>{c.email ?? "—"}</dd><dt>Phone</dt><dd>{c.phone ?? "—"}</dd><dt>Source</dt><dd>{c.source ?? "—"}</dd><dt>Expected CTC</dt><dd>{inr(c.expected_ctc, { decimals: 0 })}</dd>
        <dt>Offer</dt><dd>{c.offered_title ?? "—"}{c.offered_start_date ? ` from ${date(c.offered_start_date)}` : ""}</dd><dt>Notes</dt><dd>{c.notes ?? "—"}</dd></dl></Card>
      <Card title="Interviews">{interviews.length === 0 ? <p className="muted">None scheduled.</p> : <ul className="feed">{interviews.map((i) => <li key={i.id}>{dateTime(i.scheduled_at)} · {i.interviewer} · {label(i.status)}{i.feedback ? `: ${i.feedback}` : ""}</li>)}</ul>}</Card>
    </div><div className="stack">
      {can(ctx, "hr.recruit") && !c.employee_id && <Card title="Move stage"><Form action={`/api/candidates/${id}`} method="PATCH" submitLabel="Update" initial={{ stage: c.stage, offered_title: c.offered_title ?? "", offered_start_date: c.offered_start_date ?? "" }}
        fields={[{ name: "stage", label: "Stage", type: "select", required: true, options: ["applied", "screening", "interview", "offer", "rejected", "withdrawn"].map((s) => ({ value: s, label: label(s) })) }, { name: "offered_title", label: "Offered title" }, { name: "offered_start_date", label: "Start date", type: "date" }]} /></Card>}
      {can(ctx, "employees.manage") && c.stage === "offer" && !c.employee_id && <Card title="Hire"><p className="subtle">Creates the employee record from this candidate's details, an onboarding checklist and leave balances. Nothing is re-entered.</p>
        <Form action={`/api/candidates/${id}/hire`} submitLabel="Convert to employee" redirect="/people/{id}" initial={{ department_id: c.odept ?? "", title: c.offered_title ?? "", start_date: c.offered_start_date ?? "" }}
          fields={[{ name: "title", label: "Job title" }, { name: "department_id", label: "Department", type: "select", options: await deptOptions(ctx) }, { name: "manager_id", label: "Reports to", type: "select", options: emps }, { name: "start_date", label: "Start date", type: "date" }]} /></Card>}
    </div></div>
  </div>;
}
