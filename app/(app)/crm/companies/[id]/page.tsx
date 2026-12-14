import { notFound } from "next/navigation";
import { need, needModule } from "@/lib/page";
import { one, q } from "@/lib/db";
import { can } from "@/lib/ctx";
import { PageHead, Card, Table, Status } from "@/components/ui";
import { Form } from "@/components/client";
import { date, dateTime, inr, label } from "@/lib/format";
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await need(); needModule(ctx, "crm");
  if (!can(ctx, "crm.read")) notFound();
  const { id } = await params;
  const c = await one(`select c.*, u.name owner_name from crm_companies c left join users u on u.id=c.owner_id where c.id=$1 and c.company_id=$2`, [id, ctx.company.id]).catch(() => null);
  if (!c) notFound();
  const [contacts, opps, acts, projects] = await Promise.all([
    q(`select * from crm_contacts where crm_company_id=$1 order by name`, [id]),
    q(`select * from opportunities where crm_company_id=$1 order by created_at desc`, [id]),
    q(`select a.*, u.name author from crm_activities a left join users u on u.id=a.author_id where a.crm_company_id=$1 order by occurred_at desc limit 30`, [id]),
    q(`select id, code, name, status from projects where crm_company_id=$1`, [id]),
  ]);
  return <div className="content">
    <PageHead title={c.name} crumbs={[{ href: "/crm/companies", label: "Companies" }]} meta={`${c.industry ?? ""}${c.city ? ` · ${c.city}` : ""} · owner ${c.owner_name}`} />
    <div className="split"><div className="stack">
      <Card title="Opportunities"><Table head={["Deal", "Stage", "#Amount", "Close"]}>{opps.map((o) => <tr key={o.id}><td><a className="row-link" href={`/crm/opportunities/${o.id}`}>{o.name}</a></td><td><Status s={o.stage} /></td><td className="num">{inr(o.amount, { decimals: 0 })}</td><td>{date(o.expected_close)}</td></tr>)}</Table></Card>
      {projects.length > 0 && <Card title="Projects"><ul className="feed">{projects.map((p) => <li key={p.id}><a href={`/projects/${p.id}`}>{p.code} {p.name}</a> <Status s={p.status} /></li>)}</ul></Card>}
      <Card title="Communication history"><ul className="feed">{acts.map((a) => <li key={a.id}><strong>{label(a.kind)}</strong> · {a.summary} <span className="subtle">· {a.author} · {dateTime(a.occurred_at)}</span></li>)}</ul></Card>
    </div><div className="stack">
      <Card title="Contacts"><ul className="feed">{contacts.map((ct) => <li key={ct.id}><strong>{ct.name}</strong> · {ct.title}<br /><span className="subtle">{ct.email} {ct.phone}</span></li>)}</ul>
        {can(ctx, "crm.write") && <details><summary>Add contact</summary><Form action="/api/crm/contacts" extra={{ crm_company_id: id }} submitLabel="Add contact" resetOnSuccess fields={[{ name: "name", label: "Name", required: true }, { name: "title", label: "Title" }, { name: "email", label: "Email", type: "email" }, { name: "phone", label: "Phone" }]} /></details>}</Card>
    </div></div>
  </div>;
}
