import { need, SP } from "@/lib/page";
import { q } from "@/lib/db";
import { PageHead, Card, Status, Table, Empty } from "@/components/ui";
import { ActionButton, FilterBar } from "@/components/client";
import { SettingsTabs, requireSetting } from "../tabs";
import { dateTime, label } from "@/lib/format";
export const metadata = { title: "Background jobs and email" };
export default async function Page({ searchParams }: { searchParams: SP }) {
  const ctx = await need(); requireSetting(ctx, "jobs.manage");
  const sp = await searchParams;
  const params: unknown[] = [ctx.company.id]; let where = "company_id=$1";
  if (sp.status) { params.push(sp.status); where += ` and status=$${params.length}`; }
  const jobs = await q(`select id, kind, status, attempts, max_attempts, run_at, last_error, created_at, finished_at from jobs where ${where} order by created_at desc limit 100`, params);
  const counts = await q(`select status, count(*)::int n from jobs where company_id=$1 group by status`, [ctx.company.id]);
  const mail = await q(`select id, to_email, subject, status, error, created_at, sent_at from email_outbox where company_id=$1 order by created_at desc limit 30`, [ctx.company.id]);
  const n = (s: string) => counts.find((c) => c.status === s)?.n ?? 0;
  return <div className="content">
    <PageHead title="Background jobs and email" meta={`Queued ${n("queued")} · running ${n("running")} · failed ${n("failed")} · done ${n("done")}. Jobs run in the worker process (npm run worker). Failed jobs retry automatically with backoff, then wait here for a manual retry.`} />
    <SettingsTabs ctx={ctx} current="/settings/jobs" />
    {!process.env.SMTP_URL && <p className="alert warn">Email provider not configured: SMTP_URL is unset, so emails are recorded below as "skipped" instead of being sent. In-app notifications still work.</p>}
    <FilterBar values={sp as any} fields={[{ name: "status", label: "Status", options: ["queued", "running", "failed", "done"].map((s) => ({ value: s, label: label(s) })) }]} />
    {jobs.length === 0 ? <Empty title="No jobs">Nothing has been queued yet.</Empty> :
    <Table head={["Job", "Created", "Attempts", "Next run / finished", "Error", "Status", ""]}>
      {jobs.map((j) => <tr key={j.id}><td><code>{j.kind}</code></td><td>{dateTime(j.created_at)}</td><td>{j.attempts} / {j.max_attempts}</td><td>{j.finished_at ? dateTime(j.finished_at) : dateTime(j.run_at)}</td>
        <td style={{ maxWidth: 320 }}>{j.last_error ?? "—"}</td><td><Status s={j.status} /></td>
        <td>{j.status === "failed" && <ActionButton url={`/api/settings/jobs/${j.id}`} label="Retry" small done="Queued again." />}</td></tr>)}
    </Table>}
    <div style={{ marginTop: 16 }}><Card title="Email log">{mail.length === 0 ? <p className="muted">No emails yet.</p> :
      <Table head={["To", "Subject", "Created", "Status", "Detail"]}>{mail.map((m) => <tr key={m.id}><td>{m.to_email}</td><td>{m.subject}</td><td>{dateTime(m.created_at)}</td><td><Status s={m.status} /></td><td>{m.error ?? (m.sent_at ? `Sent ${dateTime(m.sent_at)}` : "—")}</td></tr>)}</Table>}</Card></div>
  </div>;
}
