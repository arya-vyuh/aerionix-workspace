import { need, needModule, SP } from "@/lib/page";
import { q } from "@/lib/db";
import { can, employeeScopeSql } from "@/lib/ctx";
import { attendanceState, SESSION_MINUTES_SQL } from "@/lib/services/people";
import { PageHead, Card, Table, Status } from "@/components/ui";
import { CheckIn, Form } from "@/components/client";
import { PeopleTabs } from "../tabs";
import { date, minutes, time } from "@/lib/format";
export const metadata = { title: "Attendance" };
export default async function Page({ searchParams }: { searchParams: SP }) {
  const ctx = await need(); needModule(ctx, "attendance");
  const sp = await searchParams;
  const st = await attendanceState(ctx);
  const mine = ctx.employee ? await q(`select s.*, ${SESSION_MINUTES_SQL} worked, (select count(*) from attendance_breaks b where b.session_id=s.id) breaks,
      sh.start_time, sh.end_time, sh.break_minutes, sh.overnight from attendance_sessions s join employees e on e.id=s.employee_id left join shifts sh on sh.id=e.shift_id where s.employee_id=$1 order by s.check_in_at desc limit 14`, [ctx.employee.id]) : [];
  const teamView = can(ctx, "attendance.manage") || ctx.teamEmployeeIds.length > 0;
  const tp: unknown[] = [ctx.company.id, sp.date ?? new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10)];
  const scope = can(ctx, "attendance.manage") ? employeeScopeSql(ctx, "attendance.manage", "e", tp) : (tp.push(ctx.teamEmployeeIds), `e.id = any($${tp.length}::uuid[])`);
  const team = teamView ? await q(`select e.id, e.name, s.check_in_at, s.check_out_at, s.check_in_location is not null located, ${SESSION_MINUTES_SQL.replace(/s\.id/g, "s.id")} worked
      from employees e left join attendance_sessions s on s.employee_id=e.id and s.work_date=$2 where e.company_id=$1 and e.employment_status<>'exited' and ${scope} order by e.name`, tp) : [];
  const pending = ctx.employee ? await q(`select 'Correction' k, work_date, status from attendance_corrections where employee_id=$1 union all select 'Overtime', work_date, status from overtime_requests where employee_id=$1 order by work_date desc limit 6`, [ctx.employee.id]) : [];
  const shiftMins = (r: any) => { if (!r.start_time) return 480; const [a, b] = [r.start_time, r.end_time].map((t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))); return ((b - a + 1440) % 1440 || 1440) - Number(r.break_minutes ?? 0); };
  return <div className="content">
    <PageHead title="Attendance" meta={`Location capture: ${ctx.company.attendance_location_mode === "off" ? "off" : ctx.company.attendance_location_mode} (set by your admin).`} />
    <PeopleTabs ctx={ctx} current="/people/attendance" />
    <div className="split"><div className="stack">
      <Card title="My timesheet (last 14 sessions)">
        <Table head={["Work date", "In", "Out", "#Breaks", "#Worked", "#Over shift"]}>{mine.map((s) => { const over = Number(s.worked) - shiftMins(s); return <tr key={s.id}>
          <td>{date(s.work_date)}{s.corrected && <> <Status s="info" text="corrected" /></>}</td><td>{time(s.check_in_at)}</td><td>{s.check_out_at ? <>{time(s.check_out_at)}{date(s.check_out_at) !== date(s.check_in_at) && <span className="subtle"> next day</span>}</> : <Status s="in_progress" text="open" />}</td>
          <td className="num">{s.breaks}</td><td className="num">{minutes(s.worked)}</td><td className="num">{s.check_out_at && over > 15 ? minutes(over) : "—"}</td></tr>; })}</Table>
        <p className="subtle" style={{ marginTop: 8 }}>Overnight shifts count toward the date you checked in. Only one open check-in is allowed at a time.</p>
      </Card>
      {teamView && <Card title={`Team on ${date(tp[1] as string)}`} actions={<form><label className="sr-only" htmlFor="ad">Date</label><input id="ad" type="date" name="date" defaultValue={tp[1] as string} style={{ width: 160 }} /> <button className="btn sm">Show</button></form>}>
        <Table head={["Employee", "In", "Out", "#Worked", "Location"]}>{team.map((r) => <tr key={r.id + (r.check_in_at ?? "")}><td>{r.name}</td><td>{r.check_in_at ? time(r.check_in_at) : <Status s="todo" text="absent / not in" />}</td><td>{r.check_out_at ? time(r.check_out_at) : r.check_in_at ? "open" : "—"}</td><td className="num">{r.check_in_at ? minutes(r.worked) : "—"}</td><td>{r.located ? "captured" : "—"}</td></tr>)}</Table></Card>}
    </div><div className="stack">
      {ctx.employee && <Card title="Now">{st.open ? <p>Checked in at <strong>{time(st.since)}</strong>{st.onBreak ? ", on a break" : ""}</p> : <p className="muted">Not checked in.</p>}<CheckIn state={{ open: st.open, onBreak: st.onBreak, since: st.since }} locationMode={ctx.company.attendance_location_mode} /></Card>}
      {ctx.employee && <Card title="Request a correction"><Form action="/api/attendance/corrections" submitLabel="Send for approval" resetOnSuccess
        fields={[{ name: "work_date", label: "Work date", type: "date", required: true }, [{ name: "check_in", label: "Actual check-in", type: "datetime-local", required: true }, { name: "check_out", label: "Actual check-out", type: "datetime-local", required: true }], { name: "reason", label: "Reason", type: "textarea", required: true }]} /></Card>}
      {ctx.employee && <Card title="Request overtime"><Form action="/api/attendance/overtime" submitLabel="Send for approval" resetOnSuccess fields={[[{ name: "work_date", label: "Date", type: "date", required: true }, { name: "minutes", label: "Minutes", type: "number", required: true, min: "15" }], { name: "reason", label: "Reason", type: "textarea", required: true }]} /></Card>}
      {pending.length > 0 && <Card title="My attendance requests"><ul className="feed">{pending.map((p, i) => <li key={i}>{p.k} · {date(p.work_date)} <Status s={p.status} /></li>)}</ul></Card>}
    </div></div>
  </div>;
}
