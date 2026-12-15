import { need } from "@/lib/page";
import { myWorkSummary, teamSummary, companySummary } from "@/lib/services/dashboard";
import { PageHead, Kpi, Card, Status, Bar, Empty } from "@/components/ui";
import { CheckIn } from "@/components/client";
import { date, inr, inrShort, label, time } from "@/lib/format";
export const metadata = { title: "Home" };

export default async function Home() {
  const ctx = await need();
  const t0 = Date.now();
  const [me, team, co] = await Promise.all([myWorkSummary(ctx), teamSummary(ctx), companySummary(ctx)]);
  const ms = Date.now() - t0;
  const hour = Number(new Date().toLocaleString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hour12: false }));
  return <div className="content">
    <section className="hero" aria-labelledby="greet">
      <div><p className="eyebrow">{new Date().toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata", weekday: "long", day: "2-digit", month: "long", year: "numeric" })}</p>
        <h1 id="greet">Good {hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening"}, {ctx.user.name.split(" ")[0]}</h1>
        <p className="muted" style={{ margin: "6px 0 0" }}>{me.overdue.length ? `${me.overdue.length} overdue, ` : ""}{me.today.length} due today or in progress, {me.inbox} waiting on your approval.</p></div>
      <div className="btn-row"><a className="btn primary" href="/my-work">Open My Work</a>{me.inbox > 0 && <a className="btn" href="/approvals">Review approvals</a>}</div>
    </section>

    <div className="section-title" style={{ marginTop: 0 }}><h2>My work</h2></div>
    <div className="grid g4" style={{ marginBottom: 16 }}>
      <Kpi label="Due today or in progress" value={me.today.length} href="/my-work?filter=today" hint={`${me.tasks.length} open in total`} />
      <Kpi label="Overdue" value={me.overdue.length} href="/my-work?filter=overdue" hint={me.overdue.length ? "Needs attention" : "Nothing overdue"} />
      <Kpi label="Waiting on my approval" value={me.inbox} href="/approvals" />
      <Kpi label="My requests pending" value={me.pendingReqs.length} href="/approvals?tab=mine" hint={me.pendingReqs[0] ? `Next: ${me.pendingReqs[0].waiting_on ?? "—"}` : undefined} />
    </div>
    <div className="grid g3" style={{ marginBottom: 24 }}>
      <Card title="Today's tasks">{me.today.length === 0 ? <p className="muted">Nothing due today.</p> :
        <ul className="feed">{me.today.slice(0, 6).map((t) => <li key={t.id}><a href={`/tasks/${t.id}`}>{t.title}</a><br /><span className="subtle">{t.project_code ?? "Personal"} · <Status s={t.overdue ? "overdue" : t.status} /> · due {date(t.due_date)}</span></li>)}</ul>}</Card>
      {me.att && <Card title="Attendance">{me.att.open ? <p>Checked in at <strong>{time(me.att.since)}</strong>{me.att.onBreak ? " · on a break" : ""}</p> : <p className="muted">Not checked in.</p>}
        <CheckIn state={{ open: me.att.open, onBreak: me.att.onBreak, since: me.att.since }} locationMode={ctx.company.attendance_location_mode} /></Card>}
      <Card title="Meetings and requests">
        {me.interviews.length > 0 && <><h3>Upcoming interviews</h3><ul className="feed">{me.interviews.map((i) => <li key={i.id}><a href={`/people/hiring/${i.cid}`}>{i.candidate}</a> · {date(i.scheduled_at)} {time(i.scheduled_at)}</li>)}</ul></>}
        {me.interviews.length === 0 && <p className="subtle">No meetings scheduled. Calendar meetings arrive with the optional Meetings module.</p>}
        <h3 style={{ marginTop: 12 }}>My requests</h3>
        {me.myReqs.length === 0 ? <p className="muted">None in the last two weeks.</p> : <ul className="feed">{me.myReqs.slice(0, 4).map((r) => <li key={r.id}><a href={`/approvals/${r.id}`}>{r.title}</a><br /><Status s={r.status} />{r.waiting_on ? <span className="subtle"> waiting on {r.waiting_on}</span> : null}</li>)}</ul>}
      </Card>
    </div>

    {team && <>
      <div className="section-title"><h2>My team{team.teamSize ? ` (${team.teamSize})` : ""}</h2></div>
      <div className="grid g4" style={{ marginBottom: 16 }}>
        <Kpi label="Overdue team tasks" value={team.overdue.length} href="/tasks?scope=team&overdue=1" />
        <Kpi label="Blocked tasks" value={team.blockedTasks.length} href="/tasks?scope=team&status=blocked" />
        <Kpi label="Blocked or off-track projects" value={team.blockedProjects.length} href="/projects?health=off_track" />
        <Kpi label="On leave today" value={team.onLeave.length} href="/people/leave?view=calendar" hint={team.onLeave.map((l) => l.name).join(", ") || undefined} />
      </div>
      <div className="grid g2" style={{ marginBottom: 24 }}>
        <Card title="Overdue work">{team.overdue.length === 0 ? <p className="muted">Nothing overdue.</p> : <ul className="feed">{team.overdue.slice(0, 8).map((t) => <li key={t.id}><a href={`/tasks/${t.id}`}>{t.title}</a> <span className="subtle">· {t.assignee_name} · due {date(t.due_date)}{t.code ? ` · ${t.code}` : ""}</span></li>)}</ul>}</Card>
        <Card title="Blocked">{team.blockedTasks.length + team.blockedProjects.length === 0 ? <p className="muted">Nothing blocked.</p> : <ul className="feed">
          {team.blockedProjects.map((p) => <li key={p.id}><a href={`/projects/${p.id}`}>{p.code} {p.name}</a> <Status s={p.status === "blocked" ? "blocked" : p.health} /></li>)}
          {team.blockedTasks.map((t) => <li key={t.id}><a href={`/tasks/${t.id}`}>{t.title}</a> <span className="subtle">· {t.assignee_name}: {t.blocker}</span></li>)}</ul>}</Card>
      </div>
    </>}

    {co && <>
      <div className="section-title"><h2>Company</h2></div>
      <div className="grid g4" style={{ marginBottom: 16 }}>
        <Kpi label="Projects on track" value={`${co.health.find((h) => h.health === "on_track")?.n ?? 0} / ${co.health.reduce((s, h) => s + h.n, 0)}`} href="/projects?status=active" hint={`${co.health.find((h) => h.health === "at_risk")?.n ?? 0} at risk · ${co.health.find((h) => h.health === "off_track")?.n ?? 0} off track`} />
        {co.poOpen && <Kpi label="Outstanding purchase commitments" value={inrShort(co.poOpen.open_commit)} href="/purchasing/orders?status=partially_received" hint={`${co.poOpen.n} open PO(s), before GST`} />}
        {co.fin && <Kpi label="Invoiced / cash received" value={`${inrShort(co.fin.invoiced)} / ${inrShort(co.fin.cash_received)}`} href="/finance" hint={`${inrShort(co.fin.receivable)} receivable`} />}
        {co.pipeline.length > 0 && <Kpi label="Open pipeline (weighted)" value={inrShort(co.pipeline.filter((p) => !["won", "lost"].includes(p.stage)).reduce((s, p) => s + Number(p.weighted), 0))} href="/crm" hint={`${co.pipeline.filter((p) => !["won", "lost"].includes(p.stage)).reduce((s, p) => s + p.n, 0)} open deals`} />}
      </div>
      <div className="grid g2">
        <Card title="Spending against budget" actions={<a className="btn sm" href="/reports">Details</a>}>
          {co.spend.length === 0 ? <Empty title="No active projects" /> : <div className="bars">{co.spend.map((p) => <a key={p.id} href={`/projects/${p.id}?tab=costs`} style={{ textDecoration: "none" }}>
            <Bar label={p.code} value={Number(p.actual) + Number(p.open_commit)} max={Math.max(Number(p.budget), Number(p.actual) + Number(p.open_commit))} over={Number(p.actual) + Number(p.open_commit) > Number(p.budget)}
              text={`${inrShort(Number(p.actual) + Number(p.open_commit))} / ${inrShort(p.budget)}`} /></a>)}</div>}
          <p className="subtle" style={{ marginTop: 8 }}>Bar = actual costs + open purchase commitments (before GST) against budget.</p>
        </Card>
        {co.pipeline.length > 0 && <Card title="Customer pipeline" actions={<a className="btn sm" href="/crm">Open CRM</a>}>
          <div className="bars">{["qualification", "proposal", "negotiation", "won"].map((s) => { const r = co.pipeline.find((p) => p.stage === s); const max = Math.max(...co.pipeline.map((p) => Number(p.amount)), 1);
            return <a key={s} href={`/crm?stage=${s}`} style={{ textDecoration: "none" }}><Bar label={`${label(s)} (${r?.n ?? 0})`} value={Number(r?.amount ?? 0)} max={max} text={inr(r?.amount ?? 0, { decimals: 0 })} /></a>; })}</div>
        </Card>}
      </div>
    </>}
    <p className="subtle" style={{ marginTop: 24 }}>Dashboard data loaded in {ms} ms on the server.</p>
  </div>;
}
