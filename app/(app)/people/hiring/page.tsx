import { need, needModule } from "@/lib/page";
import { q } from "@/lib/db";
import { can } from "@/lib/ctx";
import { Forbidden, PageHead, Card } from "@/components/ui";
import { Form } from "@/components/client";
import { PeopleTabs } from "../tabs";
import { label } from "@/lib/format";
export const metadata = { title: "Hiring" };
const STAGES = ["applied", "screening", "interview", "offer", "hired"];
export default async function Page() {
  const ctx = await need(); needModule(ctx, "hr");
  if (!can(ctx, "hr.recruit")) return <Forbidden what="recruitment" />;
  const openings = await q(`select o.*, d.name dept from job_openings o left join departments d on d.id=o.department_id where o.company_id=$1 order by o.status, o.created_at desc`, [ctx.company.id]);
  const cands = await q(`select c.*, o.title opening from candidates c left join job_openings o on o.id=c.opening_id where c.company_id=$1 and c.stage not in ('rejected','withdrawn') order by c.created_at`, [ctx.company.id]);
  return <div className="content">
    <PageHead title="Hiring" meta={`${openings.filter((o) => o.status === "open").length} open role(s) · ${cands.length} active candidate(s)`} />
    <PeopleTabs ctx={ctx} current="/people/hiring" />
    <div className="board" style={{ marginBottom: 16 }}>{STAGES.map((s) => { const col = cands.filter((c) => c.stage === s); return <section key={s} className="col" aria-label={`${label(s)}: ${col.length}`}>
      <div className="col-head"><span>{label(s)}</span><span>{col.length}</span></div>
      {col.map((c) => <article key={c.id} className="tcard"><a className="title" href={`/people/hiring/${c.id}`}>{c.name}</a><span className="subtle">{c.opening ?? "General"} · {c.source ?? "—"}</span></article>)}</section>; })}</div>
    <div className="grid g2">
      <Card title="Add candidate"><Form action="/api/candidates" submitLabel="Add candidate" resetOnSuccess fields={[{ name: "name", label: "Name", required: true }, [{ name: "email", label: "Email", type: "email" }, { name: "phone", label: "Phone" }],
        [{ name: "opening_id", label: "Role", type: "select", options: openings.map((o) => ({ value: o.id, label: o.title })) }, { name: "source", label: "Source" }, { name: "expected_ctc", label: "Expected CTC (₹)", type: "number" }]]} /></Card>
      <Card title="Open roles"><ul className="feed">{openings.map((o) => <li key={o.id}><strong>{o.title}</strong> · {o.dept ?? "—"} · {label(o.status)}</li>)}</ul></Card>
    </div>
  </div>;
}
