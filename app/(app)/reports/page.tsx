import { notFound } from "next/navigation";
import { need } from "@/lib/page";
import { q } from "@/lib/db";
import { can, projectScopeSql, scopeOf } from "@/lib/ctx";
import { PageHead, Card, Table, Status, Bar } from "@/components/ui";
import { projectFinancials, METRIC_DEFINITIONS } from "@/lib/services/finance";
import { date, inr, inrShort, label, qty } from "@/lib/format";
export const metadata = { title: "Reports" };

/** Reports reuse the same scoped queries as the screens: each section shows only rows the viewer may see. */
export default async function Page() {
  const ctx = await need();
  const company = can(ctx, "reports.company");
  if (!company && !can(ctx, "finance.read") && !can(ctx, "projects.manage")) notFound();
  const m = ctx.modules;
  const t0 = Date.now();

  const pp: unknown[] = [ctx.company.id];
  const projects = m.has("projects") ? await q(`select p.id, p.code, p.name, p.status, p.health, p.due_date, p.budget, u.name owner,
      (select count(*)::int from tasks t where t.project_id=p.id and t.status<>'done') open_tasks,
      (select count(*)::int from tasks t where t.project_id=p.id and t.status<>'done' and t.due_date < current_date) overdue_tasks,
      (select count(*)::int from milestones ms where ms.project_id=p.id and ms.status='open' and ms.due_date < current_date) late_milestones
      from projects p left join users u on u.id=p.owner_id where p.company_id=$1 and p.status not in ('cancelled') and ${projectScopeSql(ctx, "p", pp)} order by p.status='completed', p.code`, pp) : [];
  const showMoney = company || can(ctx, "finance.read");
  const money = showMoney ? await Promise.all(projects.map(async (p) => ({ id: p.id, f: await projectFinancials(p.id) }))) : [];
  const fin = (id: string) => money.find((x) => x.id === id)?.f;

  const pipeline = m.has("crm") && company ? await q(`select stage, count(*)::int n, coalesce(sum(amount),0) amount, coalesce(sum(amount*probability/100.0),0) weighted from opportunities where company_id=$1 group by stage order by array_position(array['qualification','proposal','negotiation','won','lost'], stage)`, [ctx.company.id]) : [];
  const outstanding = m.has("purchasing") && (company || scopeOf(ctx, "purchasing.read").all) ? await q(`select o.id, o.number, v.name vendor, o.expected_date, p.code project_code,
      sum(pl.qty_ordered-pl.qty_received) outstanding, sum((pl.qty_ordered-pl.qty_received)*pl.unit_price) value
      from purchase_orders o join vendors v on v.id=o.vendor_id join po_lines pl on pl.po_id=o.id and pl.kind='item' left join projects p on p.id=o.project_id
      where o.company_id=$1 and o.status in ('issued','partially_received') group by o.id, v.name, p.code order by o.expected_date nulls last`, [ctx.company.id]) : [];
  const headcount = m.has("people") && company ? await q(`select coalesce(d.name,'No department') dept, count(*)::int n, count(*) filter (where e.employment_status='on_leave')::int on_leave from employees e left join departments d on d.id=e.department_id where e.company_id=$1 and e.employment_status<>'exited' group by d.name order by 1`, [ctx.company.id]) : [];
  const ms = Date.now() - t0;

  return <div className="content">
    <PageHead title="Reports" meta={company ? "Company-wide. Amounts exclude GST unless labelled cash." : "Limited to the projects in your scope."}
      actions={<><a className="btn" href="/api/export/projects">Export projects CSV</a>{scopeOf(ctx, "finance.read").all && <a className="btn" href="/api/export/invoices">Export invoices CSV</a>}</>} />
    <Card title="Project health and spend against budget">
      {projects.length === 0 ? <p className="muted">No projects in your scope.</p> :
      <Table head={["Project", "Owner", "Health", "Due", "#Open tasks", "#Overdue", "#Late milestones", ...(showMoney ? ["#Budget", "#Forecast", "Forecast vs budget"] : [])]}>
        {projects.map((p) => { const f = fin(p.id); return <tr key={p.id}><td><a className="row-link" href={`/projects/${p.id}`}>{p.code}</a> <span className="subtle">{p.name}</span></td><td>{p.owner ?? "—"}</td>
          <td><Status s={p.status === "completed" ? "completed" : p.health} /></td><td>{date(p.due_date)}</td><td className="num">{p.open_tasks}</td><td className="num">{p.overdue_tasks}</td><td className="num">{p.late_milestones}</td>
          {showMoney && f && <><td className="num">{inr(f.budget)}</td><td className="num">{inr(f.forecast)}</td><td style={{ minWidth: 150 }}><Bar label={`${p.code} forecast against budget`} value={f.forecast} max={f.budget || 1} text={f.budget ? `${Math.round((f.forecast / f.budget) * 100)}%` : "No budget"} over={f.forecast > f.budget} /></td></>}</tr>; })}
      </Table>}
    </Card>
    <div className="grid g2" style={{ marginTop: 16 }}>
      {pipeline.length > 0 && <Card title="Sales pipeline">
        <Table head={["Stage", "#Deals", "#Value", "#Weighted"]}>{pipeline.map((r) => <tr key={r.stage}><td><a href={`/crm?stage=${r.stage}`}>{label(r.stage)}</a></td><td className="num">{r.n}</td><td className="num">{inrShort(r.amount)}</td><td className="num">{inrShort(r.weighted)}</td></tr>)}</Table>
        <p className="subtle">Weighted value = deal amount × stated probability.</p></Card>}
      {outstanding.length > 0 && <Card title="Deliveries still outstanding">
        <Table head={["PO", "Vendor", "Project", "Expected", "#Units", "#Value"]}>{outstanding.map((r) => <tr key={r.id}><td><a href={`/purchasing/orders/${r.id}`}>{r.number}</a></td><td>{r.vendor}</td><td>{r.project_code ?? "—"}</td><td>{date(r.expected_date)}</td><td className="num">{qty(r.outstanding)}</td><td className="num">{inrShort(r.value)}</td></tr>)}</Table></Card>}
      {headcount.length > 0 && <Card title="Headcount by department">
        <Table head={["Department", "#People", "#On leave"]}>{headcount.map((r) => <tr key={r.dept}><td>{r.dept}</td><td className="num">{r.n}</td><td className="num">{r.on_leave}</td></tr>)}</Table></Card>}
      {showMoney && <Card title="Metric definitions"><dl className="props">{METRIC_DEFINITIONS.map((d) => <div key={d.name} style={{ display: "contents" }}><dt>{d.name}</dt><dd>{d.def}</dd></div>)}</dl></Card>}
    </div>
    <p className="subtle" style={{ marginTop: 12 }}>Generated in {ms} ms on the server.</p>
  </div>;
}
