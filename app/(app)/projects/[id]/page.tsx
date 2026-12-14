import { notFound } from "next/navigation";
import { need, needModule, pinned, usersOptions, SP } from "@/lib/page";
import { q, one } from "@/lib/db";
import { can, canManageProject, canSeeProject } from "@/lib/ctx";
import { projectFinancials, METRIC_DEFINITIONS } from "@/lib/services/finance";
import { docScopeSql } from "@/lib/services/documents";
import { PageHead, Status, Table, Card, Tabs, Empty, Bar } from "@/components/ui";
import { Form, PinButton, TaskBoard } from "@/components/client";
import { Timeline } from "@/components/timeline";
import { date, dateTime, inr, label, qty } from "@/lib/format";

const COLS = [{ value: "todo", label: "To do" }, { value: "in_progress", label: "In progress" }, { value: "blocked", label: "Blocked" }, { value: "done", label: "Done" }];

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const ctx = await need(); needModule(ctx, "projects");
  const { id } = await params; const sp = await searchParams;
  const p = await one(`select p.*, u.name owner_name, d.name dept, cc.name customer, ct.name contact_name, ct.email contact_email, o.name opp_name
                       from projects p left join users u on u.id=p.owner_id left join departments d on d.id=p.department_id left join crm_companies cc on cc.id=p.crm_company_id
                       left join crm_contacts ct on ct.id=p.contact_id left join opportunities o on o.id=p.opportunity_id where p.id=$1 and p.company_id=$2`, [id, ctx.company.id]).catch(() => null);
  if (!p || !canSeeProject(ctx, p)) notFound();
  const tab = sp.tab ?? "overview";
  const manage = canManageProject(ctx, p);
  const showMoney = can(ctx, "finance.read") || p.owner_id === ctx.user.id || can(ctx, "reports.company");
  const [tasks, milestones, members, activity, prs, pos, receipts] = await Promise.all([
    q(`select t.*, u.name assignee_name, (t.due_date < current_date and t.status<>'done') overdue from tasks t left join users u on u.id=t.assignee_id where t.project_id=$1 and t.parent_id is null order by t.position`, [id]),
    q(`select m.*, u.name owner_name, (select count(*) from tasks where milestone_id=m.id and status<>'done') open from milestones m left join users u on u.id=m.owner_id where project_id=$1 order by due_date nulls last`, [id]),
    q(`select u.id, u.name, pm.role from project_members pm join users u on u.id=pm.user_id where pm.project_id=$1 order by pm.role desc, u.name`, [id]),
    q(`select a.*, u.name actor from activity a left join users u on u.id=a.actor_id where a.project_id=$1 order by a.at desc limit 40`, [id]),
    ctx.modules.has("purchasing") ? q(`select pr.id, pr.number, pr.title, pr.status, (select sum(qty) from purchase_request_lines where pr_id=pr.id) qty from purchase_requests pr where pr.project_id=$1 order by pr.created_at desc`, [id]) : [],
    ctx.modules.has("purchasing") ? q(`select po.id, po.number, po.status, po.subtotal, v.name vendor, (select sum(qty_ordered) from po_lines where po_id=po.id and kind='item') ordered, (select sum(qty_received) from po_lines where po_id=po.id and kind='item') received
                                        from purchase_orders po join vendors v on v.id=po.vendor_id where po.project_id=$1 order by po.created_at desc`, [id]) : [],
    ctx.modules.has("purchasing") ? q(`select g.id, g.number, g.received_on, po.id po_id, po.number po_number, v.name vendor, (select sum(qty_received) from goods_receipt_lines where receipt_id=g.id) qty
                                        from goods_receipts g join purchase_orders po on po.id=g.po_id join vendors v on v.id=po.vendor_id where po.project_id=$1 order by g.created_at desc`, [id]) : [],
  ]);
  const dp: unknown[] = [ctx.company.id, id];
  const docs = ctx.modules.has("documents") ? await q(`select d.*, u.name owner_name from documents d join folders f on f.id=d.folder_id left join users u on u.id=d.owner_id where d.company_id=$1 and f.project_id=$2 and ${docScopeSql(ctx, dp)} order by d.updated_at desc`, dp) : [];
  const fin = showMoney && ctx.modules.has("finance") ? await projectFinancials(id) : null;
  const users = await usersOptions(ctx);
  const open = tasks.filter((t) => t.status !== "done"), overdue = tasks.filter((t) => t.overdue), blocked = tasks.filter((t) => t.status === "blocked");
  const base = `/projects/${id}`;
  return <div className="content">
    <PageHead title={<>{p.code} <span style={{ fontWeight: 400 }}>{p.name}</span></>} crumbs={[{ href: "/projects", label: "Projects" }]}
      meta={<span className="btn-row"><Status s={p.status} /><Status s={p.health} /><span>Owner {p.owner_name}{p.dept ? ` · ${p.dept}` : ""} · {date(p.start_date)} to {date(p.due_date)}</span></span>}
      actions={<>{(manage || ctx.projectIds.includes(id)) && <a className="btn primary" href={`${base}?tab=tasks#new-task`}>Add task</a>}
        {ctx.modules.has("purchasing") && can(ctx, "purchasing.request") && <a className="btn" href={`/purchasing/requests/new?project=${id}`}>Request purchase</a>}
        <PinButton path={base} label={p.code} pinned={await pinned(ctx, base)} /></>} />
    <div className="grid g4" style={{ marginBottom: 16 }}>
      <a className="kpi" href={`${base}?tab=tasks`}><div className="label">Open tasks</div><div className="value">{open.length}</div><div className="hint">{overdue.length} overdue · {blocked.length} blocked</div></a>
      <a className="kpi" href={`${base}?tab=overview`}><div className="label">Next milestone</div><div className="value" style={{ fontSize: 16 }}>{milestones.find((m) => m.status === "open")?.name ?? "—"}</div><div className="hint">{date(milestones.find((m) => m.status === "open")?.due_date)}</div></a>
      <a className="kpi" href={`${base}?tab=purchasing`}><div className="label">Deliveries</div><div className="value">{qty(pos.reduce((s, x) => s + Number(x.received ?? 0), 0))}</div><div className="hint">{qty(pos.reduce((s, x) => s + Number(x.ordered ?? 0) - Number(x.received ?? 0), 0))} outstanding across {pos.length} PO(s)</div></a>
      {fin ? <a className="kpi" href={`${base}?tab=costs`}><div className="label">Forecast vs budget</div><div className="value">{inr(fin.forecast, { decimals: 0 })}</div><div className="hint">of {inr(fin.budget, { decimals: 0 })} · {fin.remaining_budget >= 0 ? `${inr(fin.remaining_budget, { decimals: 0 })} left` : `${inr(-fin.remaining_budget, { decimals: 0 })} over`}</div></a>
        : <div className="kpi"><div className="label">Members</div><div className="value">{members.length}</div></div>}
    </div>
    <Tabs current={`${base}?tab=${tab}`} items={[{ href: `${base}?tab=overview`, label: "Overview" }, { href: `${base}?tab=tasks`, label: "Tasks", count: open.length }, { href: `${base}?tab=timeline`, label: "Timeline" },
      ...(ctx.modules.has("purchasing") ? [{ href: `${base}?tab=purchasing`, label: "Purchasing", count: prs.length }] : []), ...(ctx.modules.has("documents") ? [{ href: `${base}?tab=documents`, label: "Documents", count: docs.length }] : []),
      ...(fin ? [{ href: `${base}?tab=costs`, label: "Costs" }] : []), { href: `${base}?tab=activity`, label: "Activity" }]} />

    {tab === "overview" && <div className="split"><div className="stack">
      {p.description && <Card title="About"><p>{p.description}</p></Card>}
      <Card title="Milestones">
        {milestones.length === 0 ? <p className="muted">No milestones yet.</p> : <Table head={["Milestone", "Owner", "Due", "#Open tasks", "Status"]}>
          {milestones.map((m) => <tr key={m.id}><td>{m.name}</td><td>{m.owner_name ?? "—"}</td><td>{date(m.due_date)}</td><td className="num">{m.open}</td><td><Status s={m.status === "open" && m.due_date && m.due_date < new Date().toISOString().slice(0, 10) ? "overdue" : m.status} /></td></tr>)}</Table>}
        {manage && <details style={{ marginTop: 12 }}><summary><strong>Add milestone</strong></summary><div style={{ marginTop: 12 }}><Form action={`/api/projects/${id}/milestones`} submitLabel="Add milestone" resetOnSuccess
          fields={[[{ name: "name", label: "Milestone", required: true }, { name: "due_date", label: "Due", type: "date" }, { name: "owner_id", label: "Owner", type: "select", options: users }]]} /></div></details>}
      </Card>
      <Card title="Recent activity"><ul className="feed">{activity.slice(0, 8).map((a) => <li key={a.id}>{a.link ? <a href={a.link}>{a.summary}</a> : a.summary} <span className="subtle">· {dateTime(a.at)}</span></li>)}</ul></Card>
    </div><div className="stack">
      {(p.customer || p.opp_name) && <Card title="Customer"><dl className="props"><dt>Company</dt><dd>{p.crm_company_id ? <a className="link" href={`/crm/companies/${p.crm_company_id}`}>{p.customer}</a> : "—"}</dd>
        <dt>Contact</dt><dd>{p.contact_name ?? "—"}{p.contact_email ? <><br /><span className="subtle">{p.contact_email}</span></> : null}</dd>
        <dt>Opportunity</dt><dd>{p.opportunity_id ? <a className="link" href={`/crm/opportunities/${p.opportunity_id}`}>{p.opp_name}</a> : "—"}</dd></dl></Card>}
      <Card title={`Members (${members.length})`}><ul className="feed">{members.map((m) => <li key={m.id}>{m.name} <span className="subtle">{m.role}</span></li>)}</ul>
        {manage && <Form action={`/api/projects/${id}/members`} submitLabel="Add member" fields={[{ name: "user_id", label: "Add a member", type: "select", options: users.filter((u) => !members.some((m) => m.id === u.value)), required: true }]} />}</Card>
    </div></div>}

    {tab === "tasks" && <div className="stack">
      {tasks.length ? <TaskBoard columns={COLS} tasks={tasks.map((t) => ({ id: t.id, title: t.title, status: t.status, priority: t.priority, assignee_name: t.assignee_name, due_date: t.due_date, blocker: t.blocker, overdue: t.overdue }))} /> : <Empty title="No tasks yet" />}
      {(manage || ctx.projectIds.includes(id)) && <Card title="Add task" id="new-task"><Form action="/api/tasks" extra={{ project_id: id }} submitLabel="Add task" resetOnSuccess initial={{ priority: "medium" }}
        fields={[{ name: "title", label: "Task", required: true }, [{ name: "assignee_id", label: "Assignee", type: "select", options: users }, { name: "milestone_id", label: "Milestone", type: "select", options: milestones.map((m) => ({ value: m.id, label: m.name })) },
          { name: "priority", label: "Priority", type: "select", options: ["low", "medium", "high", "urgent"].map((x) => ({ value: x, label: label(x) })), required: true }, { name: "due_date", label: "Due", type: "date" },
          { name: "recurrence", label: "Repeats", type: "select", options: ["daily", "weekly", "monthly"].map((x) => ({ value: x, label: label(x) })) }]]} /></Card>}
    </div>}

    {tab === "timeline" && <Timeline from={p.start_date ?? new Date().toISOString().slice(0, 10)} to={p.due_date ?? new Date(Date.now() + 90 * 864e5).toISOString().slice(0, 10)}
      rows={[...milestones.map((m) => ({ id: m.id, label: `◆ ${m.name}`, end: m.due_date, milestone: true })), ...tasks.filter((t) => t.due_date).map((t) => ({ id: t.id, label: t.title, href: `/tasks/${t.id}`, start: String(t.created_at.toISOString?.() ?? t.created_at).slice(0, 10), end: t.due_date }))]} />}

    {tab === "purchasing" && <div className="stack">
      <Card title="Purchase requests">{prs.length === 0 ? <p className="muted">None.</p> : <Table head={["Request", "#Qty", "Status"]}>{prs.map((r) => <tr key={r.id}><td><a className="row-link" href={`/purchasing/requests/${r.id}`}>{r.number}</a> {r.title}</td><td className="num">{qty(r.qty)}</td><td><Status s={r.status} /></td></tr>)}</Table>}</Card>
      <Card title="Purchase orders and outstanding quantities">{pos.length === 0 ? <p className="muted">None.</p> : <Table head={["PO", "Vendor", "#Ordered", "#Received", "#Outstanding", ...(showMoney ? ["#Value before GST"] : []), "Status"]}>
        {pos.map((r) => <tr key={r.id}><td><a className="row-link" href={`/purchasing/orders/${r.id}`}>{r.number}</a></td><td>{r.vendor}</td><td className="num">{qty(r.ordered)}</td><td className="num">{qty(r.received)}</td><td className="num"><strong>{qty(Number(r.ordered) - Number(r.received))}</strong></td>{showMoney && <td className="num">{inr(r.subtotal)}</td>}<td><Status s={r.status} /></td></tr>)}</Table>}</Card>
      <Card title="Deliveries">{receipts.length === 0 ? <p className="muted">Nothing delivered yet.</p> : <ul className="feed">{receipts.map((r) => <li key={r.id}><strong>{qty(r.qty)}</strong> received on {date(r.received_on)} from {r.vendor} · <a href={`/purchasing/orders/${r.po_id}`}>{r.po_number}</a> ({r.number})</li>)}</ul>}</Card>
    </div>}

    {tab === "documents" && <Card title="Documents" actions={<a className="btn" href={`/documents?project=${id}&upload=1`}>Upload</a>}>
      {docs.length === 0 ? <p className="muted">No documents yet.</p> : <Table head={["Document", "Owner", "Version", "Status", "Updated"]}>{docs.map((d) => <tr key={d.id}><td><a className="row-link" href={`/documents/${d.id}`}>{d.title}</a></td><td>{d.owner_name}</td><td>v{d.current_version}</td><td><Status s={d.status} /></td><td>{date(d.updated_at)}</td></tr>)}</Table>}</Card>}

    {tab === "costs" && fin && <div className="split"><Card title="Budget and costs (before GST)">
      <div className="bars" style={{ marginBottom: 16 }}>
        <Bar label="Budget" value={fin.budget} max={Math.max(fin.budget, fin.forecast)} text={inr(fin.budget, { decimals: 0 })} />
        <Bar label="Actual costs" value={fin.actual_cost} max={Math.max(fin.budget, fin.forecast)} text={inr(fin.actual_cost, { decimals: 0 })} />
        <Bar label="Forecast (actual + open)" value={fin.forecast} max={Math.max(fin.budget, fin.forecast)} text={inr(fin.forecast, { decimals: 0 })} over={fin.forecast > fin.budget} />
      </div>
      <Table head={["Figure", "#Amount"]}>
        {([["Approved purchase commitments (PO value)", fin.committed], ["  of which billed by suppliers (at PO price)", fin.billed_at_po_price], ["  of which still open (remaining commitment)", fin.open_commitment], ["  received but not yet billed", fin.received_not_billed],
          ["Supplier bills recorded", fin.billed], ["Bill price variance vs PO", fin.price_variance], ["Approved expenses", fin.expenses], ["Stock issued from general stores", fin.stock_issued], ["Actual costs", fin.actual_cost], ["Forecast cost", fin.forecast], ["Budget remaining", fin.remaining_budget],
          ["Cash paid (incl. GST)", fin.cash_paid], ["Invoiced revenue", fin.invoiced], ["Cash received (incl. GST)", fin.cash_received]] as [string, number][]).map(([k, v]) => <tr key={k}><td style={{ whiteSpace: "pre" }}>{k}</td><td className="num">{inr(v)}</td></tr>)}
      </Table></Card>
      <Card title="How these are calculated"><ul className="feed">{METRIC_DEFINITIONS.map((m) => <li key={m.name}><strong>{m.name}.</strong> {m.def}</li>)}</ul></Card></div>}

    {tab === "activity" && <Card title="Activity history"><ul className="feed">{activity.map((a) => <li key={a.id}><strong>{a.actor ?? "System"}</strong>: {a.link ? <a href={a.link}>{a.summary}</a> : a.summary} <span className="subtle">· {dateTime(a.at)}</span></li>)}</ul></Card>}
  </div>;
}
