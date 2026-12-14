import { need, needModule, pinned, SP } from "@/lib/page";
import { q } from "@/lib/db";
import { can } from "@/lib/ctx";
import { Forbidden, PageHead, Table, Status } from "@/components/ui";
import { CrmTabs } from "./tabs";
import { PinButton, FilterBar } from "@/components/client";
import { date, inr, inrShort, label } from "@/lib/format";
export const metadata = { title: "Customers" };
const STAGES = ["qualification", "proposal", "negotiation", "won", "lost"];
export default async function Page({ searchParams }: { searchParams: SP }) {
  const ctx = await need(); needModule(ctx, "crm");
  if (!can(ctx, "crm.read")) return <Forbidden what="CRM" />;
  const sp = await searchParams;
  const params: unknown[] = [ctx.company.id];
  let where = "o.company_id=$1";
  if (sp.stage) { params.push(sp.stage); where += ` and o.stage=$${params.length}`; }
  if (sp.q) { params.push(`%${sp.q}%`); where += ` and (o.name ilike $${params.length} or c.name ilike $${params.length})`; }
  if (sp.mine) { params.push(ctx.user.id); where += ` and o.owner_id=$${params.length}`; }
  const rows = await q(`select o.*, c.name company, u.name owner_name, (o.follow_up_on < current_date and o.stage not in ('won','lost')) overdue from opportunities o left join crm_companies c on c.id=o.crm_company_id left join users u on u.id=o.owner_id where ${where} order by o.expected_close nulls last`, params);
  const followups = rows.filter((r) => r.follow_up_on && !["won", "lost"].includes(r.stage)).sort((a, b) => a.follow_up_on.localeCompare(b.follow_up_on)).slice(0, 6);
  return <div className="content">
    <PageHead title="Customers" meta="Pipeline by stage. Win a deal, then turn it into a project in one step."
      actions={<>{can(ctx, "crm.write") && <a className="btn primary" href="/crm/opportunities/new">New opportunity</a>}<PinButton path="/crm" label="Customers" pinned={await pinned(ctx, "/crm")} /></>} />
    <CrmTabs current="/crm" />
    <FilterBar values={sp as any} fields={[{ name: "q", label: "Search deals or companies" }, { name: "stage", label: "Stage", options: STAGES.map((s) => ({ value: s, label: label(s) })) }, { name: "mine", label: "Owner", options: [{ value: "1", label: "Me" }] }]} />
    {sp.stage || sp.q ? <Table head={["Opportunity", "Company", "Stage", "#Amount", "#Prob.", "Close", "Follow-up", "Owner"]}>{rows.map((o) => <tr key={o.id}><td><a className="row-link" href={`/crm/opportunities/${o.id}`}>{o.name}</a></td><td>{o.company}</td><td><Status s={o.stage} /></td><td className="num">{inr(o.amount, { decimals: 0 })}</td><td className="num">{o.probability}%</td><td>{date(o.expected_close)}</td><td>{date(o.follow_up_on)}{o.overdue && <> <Status s="overdue" /></>}</td><td>{o.owner_name}</td></tr>)}</Table> :
    <div className="board">{STAGES.map((s) => { const col = rows.filter((r) => r.stage === s); return <section key={s} className="col" aria-label={`${label(s)}: ${col.length} deals`}>
      <div className="col-head"><span>{label(s)}</span><span>{inrShort(col.reduce((a, r) => a + Number(r.amount), 0))}</span></div>
      {col.map((o) => <article key={o.id} className="tcard"><a className="title" href={`/crm/opportunities/${o.id}`}>{o.name}</a><span className="subtle">{o.company} · {inr(o.amount, { decimals: 0 })}{o.follow_up_on ? ` · follow up ${date(o.follow_up_on)}` : ""}{o.overdue ? " (overdue)" : ""}</span></article>)}</section>; })}</div>}
    {followups.length > 0 && <div className="card" style={{ marginTop: 16 }}><h2>Follow-ups due</h2><ul className="feed">{followups.map((o) => <li key={o.id}><a href={`/crm/opportunities/${o.id}`}>{o.name}</a> · {date(o.follow_up_on)}{o.overdue && <> <Status s="overdue" /></>}</li>)}</ul></div>}
  </div>;
}
