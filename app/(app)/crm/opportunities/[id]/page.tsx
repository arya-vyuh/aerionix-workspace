import { notFound } from "next/navigation";
import { need, needModule, usersOptions, deptOptions } from "@/lib/page";
import { one, q } from "@/lib/db";
import { can } from "@/lib/ctx";
import { PageHead, Card, Status } from "@/components/ui";
import { Form, ActionButton } from "@/components/client";
import { date, dateTime, inr, label } from "@/lib/format";
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await need(); needModule(ctx, "crm");
  if (!can(ctx, "crm.read")) notFound();
  const { id } = await params;
  const o = await one(`select o.*, c.name company, ct.name contact_name, ct.email contact_email, u.name owner_name, p.code project_code from opportunities o left join crm_companies c on c.id=o.crm_company_id
                       left join crm_contacts ct on ct.id=o.contact_id left join users u on u.id=o.owner_id left join projects p on p.id=o.project_id where o.id=$1 and o.company_id=$2`, [id, ctx.company.id]).catch(() => null);
  if (!o) notFound();
  const acts = await q(`select a.*, u.name author from crm_activities a left join users u on u.id=a.author_id where a.opportunity_id=$1 order by a.occurred_at desc`, [id]);
  const w = can(ctx, "crm.write");
  return <div className="content">
    <PageHead title={o.name} crumbs={[{ href: "/crm", label: "Customers" }]} meta={<span className="btn-row"><Status s={o.stage} /><span>{inr(o.amount, { decimals: 0 })} · {o.probability}% · owner {o.owner_name}</span></span>}
      actions={o.project_id ? <a className="btn primary" href={`/projects/${o.project_id}`}>Open project {o.project_code}</a> : undefined} />
    <div className="split"><div className="stack">
      {w && o.stage === "won" && !o.project_id && ctx.modules.has("projects") && <Card title="Create project from this deal">
        <p className="subtle">The project keeps the customer ({o.company}), contact ({o.contact_name ?? "none"}) and a link back to this opportunity and its history.</p>
        <Form action={`/api/crm/opportunities/${id}/convert`} redirect="/projects/{id}" submitLabel="Create project" initial={{ name: `${o.company ? o.company + ": " : ""}${o.name}`, owner_id: o.owner_id, budget: "" }}
          fields={[{ name: "name", label: "Project name", required: true }, [{ name: "owner_id", label: "Project owner", type: "select", options: await usersOptions(ctx) }, { name: "department_id", label: "Department", type: "select", options: await deptOptions(ctx) }, { name: "budget", label: "Budget (₹)", type: "number" }, { name: "due_date", label: "Deadline", type: "date" }]]} /></Card>}
      <Card title="Communication history">
        {w && <Form action="/api/crm/activities" extra={{ opportunity_id: id, crm_company_id: o.crm_company_id, contact_id: o.contact_id }} submitLabel="Log" resetOnSuccess
          fields={[[{ name: "kind", label: "Type", type: "select", required: true, options: ["call", "email", "meeting", "note"].map((k) => ({ value: k, label: label(k) })) }], { name: "summary", label: "What happened?", type: "textarea", required: true }]} initial={{ kind: "call" }} />}
        <ul className="feed" style={{ marginTop: 12 }}>{acts.map((a) => <li key={a.id}><strong>{label(a.kind)}</strong> · {a.summary} <span className="subtle">· {a.author} · {dateTime(a.occurred_at)}</span></li>)}</ul>
      </Card>
    </div><div className="stack">
      <Card title="Deal"><dl className="props"><dt>Company</dt><dd>{o.crm_company_id ? <a className="link" href={`/crm/companies/${o.crm_company_id}`}>{o.company}</a> : "—"}</dd><dt>Contact</dt><dd>{o.contact_name ?? "—"}<br /><span className="subtle">{o.contact_email}</span></dd>
        <dt>Expected close</dt><dd>{date(o.expected_close)}</dd><dt>Follow up</dt><dd>{date(o.follow_up_on)}</dd>{o.lost_reason && <><dt>Lost because</dt><dd>{o.lost_reason}</dd></>}{o.won_at && <><dt>Won</dt><dd>{date(o.won_at)}</dd></>}</dl></Card>
      {w && !o.project_id && <Card title="Move stage"><div className="btn-row">
        {["qualification", "proposal", "negotiation"].filter((s) => s !== o.stage).map((s) => <ActionButton key={s} url={`/api/crm/opportunities/${id}`} method="PATCH" body={{ stage: s }} label={label(s)} small />)}
        {o.stage !== "won" && <ActionButton url={`/api/crm/opportunities/${id}`} method="PATCH" body={{ stage: "won" }} label="Mark as won" variant="primary" small confirm="Mark this deal as won?" />}
        {o.stage !== "lost" && <ActionButton url={`/api/crm/opportunities/${id}`} method="PATCH" body={{ stage: "lost" }} label="Mark as lost" variant="danger" small reasonLabel="Why was it lost?" reasonRequired />}
      </div></Card>}
      {w && <Card title="Follow-up"><Form action={`/api/crm/opportunities/${id}`} method="PATCH" submitLabel="Save" initial={{ follow_up_on: o.follow_up_on ?? "", amount: o.amount, probability: o.probability }}
        fields={[{ name: "follow_up_on", label: "Next follow-up", type: "date" }, [{ name: "amount", label: "Amount (₹)", type: "number" }, { name: "probability", label: "Probability %", type: "number" }]]} /></Card>}
    </div></div>
  </div>;
}
