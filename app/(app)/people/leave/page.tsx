import { need, needModule, SP } from "@/lib/page";
import { q } from "@/lib/db";
import { can } from "@/lib/ctx";
import { leaveCalendarScopeSql } from "@/lib/services/people";
import { PageHead, Status, Table, Card } from "@/components/ui";
import { Form } from "@/components/client";
import { PeopleTabs } from "../tabs";
import { date } from "@/lib/format";
export const metadata = { title: "Leave & holidays" };

export default async function Page({ searchParams }: { searchParams: SP }) {
  const ctx = await need(); needModule(ctx, "hr");
  const sp = await searchParams;
  const now = new Date(Date.now() + 5.5 * 3600e3);
  const [y, m] = (sp.month ?? now.toISOString().slice(0, 7)).split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1)), last = new Date(Date.UTC(y, m, 0));
  const fromS = first.toISOString().slice(0, 10), toS = last.toISOString().slice(0, 10);
  const params: unknown[] = [ctx.company.id, fromS, toS];
  // Team calendar: names and dates only; reasons are never selected here.
  const absences = await q(`select l.employee_id, e.name, l.start_date, l.end_date, l.status, t.name type from leave_requests l join employees e on e.id=l.employee_id join leave_types t on t.id=l.leave_type_id
                            where l.company_id=$1 and l.status in ('approved','pending') and l.start_date <= $3 and l.end_date >= $2 and ${leaveCalendarScopeSql(ctx, params)}`, params);
  const holidays = await q(`select date::text, name, optional from holidays where company_id=$1 and date between $2 and $3 order by date`, [ctx.company.id, fromS, toS]);
  const upcoming = await q(`select date, name, optional from holidays where company_id=$1 and date >= current_date order by date limit 8`, [ctx.company.id]);
  const mine = ctx.employee ? await q(`select l.id, l.start_date, l.end_date, l.days, l.status, t.name from leave_requests l join leave_types t on t.id=l.leave_type_id where l.employee_id=$1 order by l.start_date desc limit 10`, [ctx.employee.id]) : [];
  const bal = ctx.employee ? await q(`select t.name, b.entitled, b.used, (select coalesce(sum(days),0) from leave_requests r where r.employee_id=b.employee_id and r.leave_type_id=b.leave_type_id and r.status='pending') pending
                                      from leave_balances b join leave_types t on t.id=b.leave_type_id where b.employee_id=$1 and b.year=$2 order by t.name`, [ctx.employee.id, y]) : [];
  const days: Date[] = [];
  const startPad = (first.getUTCDay() + 6) % 7;
  for (let i = 0; i < startPad; i++) days.push(new Date(first.getTime() - (startPad - i) * 864e5));
  for (let d = new Date(first); d <= last; d = new Date(d.getTime() + 864e5)) days.push(d);
  while (days.length % 7) days.push(new Date(days[days.length - 1].getTime() + 864e5));
  const prev = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7), next = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
  return <div className="content">
    <PageHead title="Leave & holidays" actions={ctx.employee ? <a className="btn primary" href="/people/leave/new">Request leave</a> : undefined} />
    <PeopleTabs ctx={ctx} current="/people/leave" />
    <div className="split"><div className="stack">
      <Card title={`Team calendar · ${first.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}`} actions={<><a className="btn sm" href={`?month=${prev}`} aria-label="Previous month">‹</a><a className="btn sm" href={`?month=${next}`} aria-label="Next month">›</a></>}>
        <ul className="cal" aria-label="Team absences by day" style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <li key={d} className="subtle" aria-hidden="true" style={{ padding: 4 }}>{d}</li>)}
          {days.map((d) => { const iso = d.toISOString().slice(0, 10); const off = d.getUTCMonth() !== m - 1;
            const hs = holidays.filter((h) => h.date === iso), ab = absences.filter((a) => a.start_date <= iso && a.end_date >= iso);
            return <li key={iso} className={`d ${off ? "off" : ""}`}>
              <span className="sr-only">{`${date(iso)}: ${[...hs.map((h) => h.name), ...ab.map((a) => `${a.name} on leave${a.status === "pending" ? " (pending)" : ""}`)].join(", ") || "no absences"}`}</span>
              <span aria-hidden="true">{d.getUTCDate()}</span>
              {hs.map((h) => <span key={h.name} className="ev hol" aria-hidden="true">{h.name}</span>)}
              {ab.map((a) => <span key={a.employee_id} className="ev" aria-hidden="true">{a.name.split(" ")[0]}{a.status === "pending" ? " (pending)" : ""}</span>)}</li>; })}
        </ul>
        <p className="subtle" style={{ marginTop: 8 }}>Shows approved and pending absences for your department and team. Leave reasons are private and never shown here.</p>
      </Card>
      {mine.length > 0 && <Card title="My requests"><Table head={["Type", "Dates", "#Days", "Status"]}>{mine.map((r) => <tr key={r.id}><td><a className="row-link" href={`/people/leave/${r.id}`}>{r.name}</a></td><td>{date(r.start_date)} – {date(r.end_date)}</td><td className="num">{r.days}</td><td><Status s={r.status} /></td></tr>)}</Table></Card>}
    </div><div className="stack">
      {bal.length > 0 && <Card title={`My balances ${y}`}><Table head={["Type", "#Left", "#Pending"]}>{bal.map((b) => <tr key={b.name}><td>{b.name}</td><td className="num">{Number(b.entitled) - Number(b.used)} / {b.entitled}</td><td className="num">{b.pending}</td></tr>)}</Table></Card>}
      <Card title="Upcoming holidays"><ul className="feed">{upcoming.map((h) => <li key={h.date + h.name}>{date(h.date)} · {h.name}{h.optional ? " (optional)" : ""}</li>)}</ul>
        {can(ctx, "leave.manage") && <details><summary>Add holiday</summary><Form action="/api/settings/holidays" submitLabel="Add holiday" resetOnSuccess fields={[{ name: "date", label: "Date", type: "date", required: true }, { name: "name", label: "Name", required: true }, { name: "optional", label: "Optional holiday", type: "checkbox" }]} /></details>}</Card>
    </div></div>
  </div>;
}
