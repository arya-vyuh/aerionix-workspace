import nodemailer, { type Transporter } from "nodemailer";
import { one, q } from "./db";

/** Process due jobs. Run by scripts/worker.ts (cron/loop) and visible + retryable in Settings → Background jobs. */
export async function runJobs(limit = 20) {
  let done = 0;
  for (let i = 0; i < limit; i++) {
    const j = await one(`update jobs set status='running', attempts=attempts+1 where id = (
                           select id from jobs where status='queued' and run_at <= now() order by run_at limit 1 for update skip locked) returning *`);
    if (!j) break;
    try {
      await handle(j);
      await q(`update jobs set status='done', finished_at=now(), last_error=null where id=$1`, [j.id]);
      done++;
    } catch (e: any) {
      const failed = j.attempts >= j.max_attempts;
      await q(`update jobs set status=$2, last_error=$3, run_at=now() + make_interval(secs => $4::int) where id=$1`, [j.id, failed ? "failed" : "queued", String(e?.message ?? e).slice(0, 1000), 30 * 2 ** j.attempts]);
    }
  }
  return done;
}

async function sendEmail(companyId: string | null, to: string, subject: string, body: string) {
  // Email provider: configure SMTP_URL (or swap for an API provider). Without it, mail is recorded as "skipped" so nothing is silently lost.
  if (!process.env.SMTP_URL) {
    await q(`insert into email_outbox(company_id, to_email, subject, body, status, error) values ($1,$2,$3,$4,'skipped','Email provider not configured (SMTP_URL unset)')`, [companyId, to, subject, body]);
    return;
  }
  const row = await one(`insert into email_outbox(company_id, to_email, subject, body, status) values ($1,$2,$3,$4,'queued') returning id`, [companyId, to, subject, body]);
  try {
    transport ??= nodemailer.createTransport(process.env.SMTP_URL);
    await transport.sendMail({ from: process.env.EMAIL_FROM ?? "Aerionix Workspace <no-reply@localhost>", to, subject, text: body });
    await q(`update email_outbox set status='sent', sent_at=now() where id=$1`, [row.id]);
  } catch (e: any) {
    await q(`update email_outbox set status='failed', error=$2 where id=$1`, [row.id, String(e?.message ?? e).slice(0, 500)]);
    throw e; // the job is retried with backoff, then shown as failed in Settings
  }
}
let transport: Transporter | undefined;

async function handle(j: any) {
  const p = j.payload ?? {};
  switch (j.kind) {
    case "email.notification": {
      const u = await one(`select email, name, status from users where id=$1`, [p.user_id]);
      if (!u || u.status !== "active") return;
      await sendEmail(j.company_id, u.email, p.title, `${p.body ?? ""}\n\n${process.env.APP_URL ?? ""}${p.link ?? ""}`);
      return;
    }
    case "email.invite":
      await sendEmail(j.company_id, p.to, `You're invited to ${p.company} Workspace`, `Hi ${p.name},\n\nSet your password: ${p.link}\nThis link expires in 7 days.`);
      return;
    case "reminders.daily": {
      // Due-today and overdue task reminders, once per day per task (dedupe via notification existence)
      const rows = await q(`select t.id, t.title, t.assignee_id, t.company_id, t.due_date < current_date overdue from tasks t
                            where t.company_id=$1 and t.status<>'done' and t.due_date <= current_date and t.assignee_id is not null
                              and not exists (select 1 from notifications n where n.user_id=t.assignee_id and n.link='/tasks/'||t.id and n.kind='deadline' and n.created_at::date=current_date)`, [j.company_id]);
      for (const r of rows) await q(`insert into notifications(company_id,user_id,kind,title,link) values ($1,$2,'deadline',$3,$4)`, [r.company_id, r.assignee_id, `${r.overdue ? "Overdue" : "Due today"}: ${r.title}`, `/tasks/${r.id}`]);
      const low = await q(`select p.id, p.sku, p.name, p.on_hand, p.reorder_level from parts p where p.company_id=$1 and p.on_hand < p.reorder_level`, [j.company_id]);
      if (low.length) {
        const buyers = await q(`select distinct ur.user_id from user_roles ur join roles r on r.id=ur.role_id where ur.company_id=$1 and 'purchasing.buy'=any(r.permissions)`, [j.company_id]);
        for (const b of buyers) await q(`insert into notifications(company_id,user_id,kind,title,link) values ($1,$2,'low_stock',$3,'/purchasing/stock?low=1')`, [j.company_id, b.user_id, `${low.length} part(s) below reorder level`]);
      }
      return;
    }
    case "test.fail":
      throw new Error("Deliberate failure for testing retries");
    default:
      throw new Error(`Unknown job kind ${j.kind}`);
  }
}

/** Enqueue daily reminders once per company per day. */
export async function scheduleDaily() {
  const cos = await q(`select id from companies`);
  for (const c of cos) await q(`insert into jobs(company_id, kind, dedupe_key) values ($1,'reminders.daily',$2) on conflict (dedupe_key) do nothing`, [c.id, `daily:${c.id}:${new Date().toISOString().slice(0, 10)}`]);
}
