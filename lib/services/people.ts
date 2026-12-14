import { PoolClient } from "pg";
import { ApiError, can, Ctx, employeeInScope, scopeOf } from "../ctx";
import { Db, one, q } from "../db";
import { audit, notify } from "../api";
import { createApproval } from "../approvals";
import { date as fdate, todayIST } from "../format";

// ---------- Employee field visibility ----------
export const PUBLIC_FIELDS = ["id", "employee_code", "name", "work_email", "phone", "title", "department_id", "manager_id", "employment_status", "employment_type", "start_date", "location", "skills", "bio", "user_id", "shift_id"];
export const PERSONAL_FIELDS = ["personal_email", "personal_phone", "address", "emergency_contact"];
export const SENSITIVE_FIELDS = ["date_of_birth", "pan", "bank_account", "ifsc", "annual_ctc", "end_date"];

/** Strip fields the viewer may not see. Self sees personal + sensitive (read-only); HR with employees.sensitive in scope sees all. */
export function redactEmployee(ctx: Ctx, e: any) {
  const isSelf = ctx.employee?.id === e.id;
  const sensitiveOk = isSelf || (can(ctx, "employees.sensitive") && employeeInScope(ctx, "employees.sensitive", e));
  const personalOk = sensitiveOk || (can(ctx, "employees.manage") && employeeInScope(ctx, "employees.manage", e));
  const out: any = {};
  for (const k of Object.keys(e)) {
    if (SENSITIVE_FIELDS.includes(k) && !sensitiveOk) continue;
    if (PERSONAL_FIELDS.includes(k) && !personalOk) continue;
    out[k] = e[k];
  }
  out._access = { sensitive: sensitiveOk, personal: personalOk, self: isSelf };
  return out;
}

// ---------- Leave ----------
/** Working days between two dates excluding Sundays, second Saturday not modelled; company holidays excluded. */
export async function leaveDays(companyId: string, start: string, end: string, half: boolean, db?: Db) {
  const hol = new Set((await q(`select date::text d from holidays where company_id=$1 and date between $2 and $3 and not optional`, [companyId, start, end], db)).map((h) => h.d));
  let n = 0;
  for (let d = new Date(start + "T00:00:00Z"); d <= new Date(end + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + 1)) {
    const iso = d.toISOString().slice(0, 10);
    if (d.getUTCDay() === 0 || hol.has(iso)) continue;
    n++;
  }
  return half ? Math.min(n, 0.5) : n;
}

export async function submitLeave(c: PoolClient, ctx: Ctx, b: { leave_type_id: string; start_date: string; end_date: string; half_day?: boolean; reason?: string | null }) {
  if (!ctx.employee) throw new ApiError(409, "Your user isn't linked to an employee record.");
  if (b.end_date < b.start_date) throw new ApiError(422, "End date is before start date.", { end_date: "Must be on or after start" });
  const lt = await one(`select * from leave_types where id=$1 and company_id=$2`, [b.leave_type_id, ctx.company.id], c);
  if (!lt) throw new ApiError(422, "Choose a leave type.", { leave_type_id: "Required" });
  const overlap = await one(`select 1 from leave_requests where employee_id=$1 and status in ('pending','approved') and daterange(start_date,end_date,'[]') && daterange($2::date,$3::date,'[]')`, [ctx.employee.id, b.start_date, b.end_date], c);
  if (overlap) throw new ApiError(409, "You already have leave requested for some of these days.");
  const days = await leaveDays(ctx.company.id, b.start_date, b.end_date, !!b.half_day, c);
  if (days <= 0) throw new ApiError(422, "These dates fall on holidays or weekly offs.");
  const year = Number(b.start_date.slice(0, 4));
  if (Number(lt.annual_quota) > 0) {
    const bal = await one(`select entitled, used from leave_balances where employee_id=$1 and leave_type_id=$2 and year=$3`, [ctx.employee.id, lt.id, year], c);
    const pending = await one(`select coalesce(sum(days),0) n from leave_requests where employee_id=$1 and leave_type_id=$2 and status='pending' and extract(year from start_date)=$3`, [ctx.employee.id, lt.id, year], c);
    const avail = Number(bal?.entitled ?? lt.annual_quota) - Number(bal?.used ?? 0) - Number(pending.n);
    if (days > avail) throw new ApiError(409, `Only ${avail} day(s) of ${lt.name} available (including pending requests).`);
  }
  const lr = await one(`insert into leave_requests(company_id, employee_id, leave_type_id, start_date, end_date, half_day, days, reason, status) values ($1,$2,$3,$4,$5,$6,$7,$8,'pending') returning *`,
    [ctx.company.id, ctx.employee.id, lt.id, b.start_date, b.end_date, !!b.half_day, days, b.reason ?? null], c);
  const ar = await createApproval(c, ctx, { kind: "leave", entityType: "leave_request", entityId: lr.id, title: `${lt.name}: ${ctx.user.name}, ${fdate(b.start_date)}–${fdate(b.end_date)} (${days} day${days === 1 ? "" : "s"})`, amount: null, link: `/people/leave/${lr.id}` });
  await q(`update leave_requests set approval_request_id=$2 where id=$1`, [lr.id, ar.id], c);
  await audit(c, ctx, "leave_request", lr.id, "create", { days, type: lt.name });
  return lr;
}

/** Can the viewer see the private reason on a leave request? Employee, current/past approvers, and HR (hr.confidential in scope). */
export async function canSeeLeaveReason(ctx: Ctx, lr: { employee_id: string; approval_request_id: string | null; department_id?: string | null }) {
  if (ctx.employee?.id === lr.employee_id) return true;
  if (can(ctx, "hr.confidential") && employeeInScope(ctx, "hr.confidential", { id: lr.employee_id, department_id: lr.department_id ?? null })) return true;
  if (lr.approval_request_id) {
    const s = await one(`select 1 from approval_steps where request_id=$1 and (approver_id=$2 or delegate_id=$2 or acted_by=$2) limit 1`, [lr.approval_request_id, ctx.user.id]);
    if (s) return true;
  }
  return false;
}

/** Team calendar visibility: own team (manager), department managers, HR/company; employees see their department's absences (no reasons). */
export function leaveCalendarScopeSql(ctx: Ctx, params: unknown[]) {
  const s = scopeOf(ctx, "employees.read");
  if (s.all || can(ctx, "leave.manage")) return "true";
  const parts: string[] = [];
  if (ctx.employee?.department_id) { params.push(ctx.employee.department_id); parts.push(`e.department_id = $${params.length}`); }
  if (ctx.teamEmployeeIds.length) { params.push(ctx.teamEmployeeIds); parts.push(`e.id = any($${params.length}::uuid[])`); }
  if (ctx.employee) { params.push(ctx.employee.id); parts.push(`e.id = $${params.length}`); }
  return parts.length ? `(${parts.join(" or ")})` : "false";
}

// ---------- Attendance ----------
export async function attendanceState(ctx: Ctx) {
  if (!ctx.employee) return { open: false, onBreak: false, since: null, session: null };
  const s = await one(`select * from attendance_sessions where employee_id=$1 and check_out_at is null`, [ctx.employee.id]);
  const br = s ? await one(`select * from attendance_breaks where session_id=$1 and end_at is null`, [s.id]) : null;
  return { open: !!s, onBreak: !!br, since: s?.check_in_at ?? null, session: s };
}

export async function attendanceAction(c: PoolClient, ctx: Ctx, action: "check_in" | "check_out" | "break_start" | "break_end", location: any) {
  if (!ctx.employee) throw new ApiError(409, "Your user isn't linked to an employee record.");
  const mode = ctx.company.attendance_location_mode;
  if (mode === "off") location = null;
  if (mode === "required" && (action === "check_in" || action === "check_out") && !location) throw new ApiError(422, "Location is required for check-in and check-out.");
  const open = await one(`select * from attendance_sessions where employee_id=$1 and check_out_at is null for update`, [ctx.employee.id], c);
  if (action === "check_in") {
    if (open) throw new ApiError(409, `You're already checked in since ${new Date(open.check_in_at).toLocaleString("en-GB", { timeZone: "Asia/Kolkata" })}. Check out first.`);
    const s = await one(`insert into attendance_sessions(company_id, employee_id, work_date, check_in_at, check_in_location) values ($1,$2,$3,now(),$4) returning *`,
      [ctx.company.id, ctx.employee.id, todayIST(), location ? JSON.stringify(location) : null], c);
    return { message: "Checked in.", session: s };
  }
  if (!open) throw new ApiError(409, "You're not checked in.");
  const br = await one(`select * from attendance_breaks where session_id=$1 and end_at is null for update`, [open.id], c);
  if (action === "break_start") {
    if (br) throw new ApiError(409, "You're already on a break.");
    await q(`insert into attendance_breaks(session_id, start_at) values ($1, now())`, [open.id], c);
    return { message: "Break started." };
  }
  if (action === "break_end") {
    if (!br) throw new ApiError(409, "You're not on a break.");
    await q(`update attendance_breaks set end_at=now() where id=$1`, [br.id], c);
    return { message: "Break ended." };
  }
  // check_out: close any open break; overnight shifts keep the work_date of check-in
  if (br) await q(`update attendance_breaks set end_at=now() where id=$1`, [br.id], c);
  const s = await one(`update attendance_sessions set check_out_at=now(), check_out_location=$2 where id=$1 returning *`, [open.id, location ? JSON.stringify(location) : null], c);
  return { message: "Checked out.", session: s };
}

/** Worked minutes for sessions = (out − in) − breaks; overtime vs. shift length. */
export const SESSION_MINUTES_SQL = `
  (extract(epoch from (coalesce(s.check_out_at, now()) - s.check_in_at))/60
   - coalesce((select sum(extract(epoch from (coalesce(b.end_at, now()) - b.start_at))/60) from attendance_breaks b where b.session_id = s.id), 0))`;

export async function requestCorrection(c: PoolClient, ctx: Ctx, b: { session_id?: string | null; work_date: string; check_in: string; check_out: string; reason: string }) {
  if (!ctx.employee) throw new ApiError(409, "Your user isn't linked to an employee record.");
  if (new Date(b.check_out) <= new Date(b.check_in)) throw new ApiError(422, "Check-out must be after check-in (overnight shifts: use the next day's date).", { check_out: "Must be after check-in" });
  if (b.session_id) { const s = await one(`select id from attendance_sessions where id=$1 and employee_id=$2`, [b.session_id, ctx.employee.id], c); if (!s) throw new ApiError(404, "Session not found."); }
  const cr = await one(`insert into attendance_corrections(company_id, employee_id, session_id, work_date, requested_check_in, requested_check_out, reason) values ($1,$2,$3,$4,$5,$6,$7) returning *`,
    [ctx.company.id, ctx.employee.id, b.session_id ?? null, b.work_date, b.check_in, b.check_out, b.reason], c);
  const ar = await createApproval(c, ctx, { kind: "attendance", entityType: "attendance_correction", entityId: cr.id, title: `Attendance correction: ${ctx.user.name}, ${fdate(b.work_date)}`, link: `/people/attendance` });
  await q(`update attendance_corrections set approval_request_id=$2 where id=$1`, [cr.id, ar.id], c);
  return cr;
}

export async function requestOvertime(c: PoolClient, ctx: Ctx, b: { work_date: string; minutes: number; reason: string }) {
  if (!ctx.employee) throw new ApiError(409, "Your user isn't linked to an employee record.");
  const o = await one(`insert into overtime_requests(company_id, employee_id, work_date, minutes, reason) values ($1,$2,$3,$4,$5) returning *`, [ctx.company.id, ctx.employee.id, b.work_date, b.minutes, b.reason], c);
  const ar = await createApproval(c, ctx, { kind: "attendance", entityType: "overtime_request", entityId: o.id, title: `Overtime: ${ctx.user.name}, ${fdate(b.work_date)} (${Math.round(b.minutes / 6) / 10} h)`, link: `/people/attendance` });
  await q(`update overtime_requests set approval_request_id=$2 where id=$1`, [o.id, ar.id], c);
  return o;
}

// ---------- Hire candidate -> employee ----------
export async function hireCandidate(c: PoolClient, ctx: Ctx, candidateId: string, b: { department_id?: string | null; manager_id?: string | null; title?: string | null; start_date?: string | null; create_login?: boolean }) {
  if (!can(ctx, "hr.recruit") || !can(ctx, "employees.manage")) throw new ApiError(403, "Only HR can convert candidates.");
  const cand = await one(`select c.*, o.department_id odept, o.title otitle from candidates c left join job_openings o on o.id=c.opening_id where c.id=$1 and c.company_id=$2 for update of c`, [candidateId, ctx.company.id], c);
  if (!cand) throw new ApiError(404, "Candidate not found.");
  if (cand.employee_id) return { id: cand.employee_id, replayed: true };
  if (!["offer", "hired"].includes(cand.stage)) throw new ApiError(409, "Move the candidate to Offer before hiring.");
  const seq = await one(`insert into sequences(company_id,name,value) values ($1,'employee',1) on conflict (company_id,name) do update set value=sequences.value+1 returning value`, [ctx.company.id], c);
  const code = `E${String(seq.value).padStart(4, "0")}`;
  const emp = await one(`insert into employees(company_id, employee_code, name, personal_email, personal_phone, title, department_id, manager_id, start_date, employment_status, annual_ctc, candidate_id)
                         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'onboarding',$10,$11) returning *`,
    [ctx.company.id, code, cand.name, cand.email, cand.phone, b.title ?? cand.offered_title ?? cand.otitle, b.department_id ?? cand.odept, b.manager_id ?? null, b.start_date ?? cand.offered_start_date, cand.expected_ctc, cand.id], c);
  await q(`update candidates set stage='hired', employee_id=$2 where id=$1`, [cand.id, emp.id], c);
  const cl = await one(`insert into checklists(company_id, employee_id, kind, title) values ($1,$2,'onboarding','Onboarding') returning id`, [ctx.company.id, emp.id], c);
  const items = ["Collect signed offer letter and ID proofs", "Create work email and workspace login", "Issue laptop and access card", "Add to payroll (bank, PAN)", "Introduce to team and assign buddy", "Safety and ESD induction for lab"];
  for (let i = 0; i < items.length; i++) await q(`insert into checklist_items(checklist_id, title, position, owner_id) values ($1,$2,$3,$4)`, [cl.id, items[i], i, ctx.user.id], c);
  for (const [lt] of [[null]]) void lt;
  const lts = await q(`select id, annual_quota from leave_types where company_id=$1`, [ctx.company.id], c);
  for (const t of lts) await q(`insert into leave_balances(company_id, employee_id, leave_type_id, year, entitled) values ($1,$2,$3,extract(year from now())::int,$4) on conflict do nothing`, [ctx.company.id, emp.id, t.id, t.annual_quota], c);
  await audit(c, ctx, "employee", emp.id, "hire_from_candidate", { candidate_id: cand.id });
  return { id: emp.id };
}

export async function ensureBalances(c: PoolClient, companyId: string, employeeId: string, year: number) {
  const lts = await q(`select id, annual_quota from leave_types where company_id=$1`, [companyId], c);
  for (const t of lts) await q(`insert into leave_balances(company_id, employee_id, leave_type_id, year, entitled) values ($1,$2,$3,$4,$5) on conflict do nothing`, [companyId, employeeId, t.id, year, t.annual_quota], c);
}

export { notify };
