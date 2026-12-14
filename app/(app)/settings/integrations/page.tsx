import { need } from "@/lib/page";
import { PageHead, Card, Status } from "@/components/ui";
import { SettingsTabs, requireSetting } from "../tabs";
import { storageStatus } from "@/lib/storage";
export const metadata = { title: "Integrations" };

/** Honest setup state of every external dependency. Nothing here is simulated. */
export default async function Page() {
  const ctx = await need(); requireSetting(ctx, "settings.manage");
  const st = storageStatus();
  const items = [
    { name: "Email delivery (SMTP)", ok: !!process.env.SMTP_URL, env: "SMTP_URL, EMAIL_FROM",
      on: `Emails are sent through the configured SMTP server from ${process.env.EMAIL_FROM ?? "the default sender"}. Failures are retried and shown under Jobs & email.`,
      off: "Not configured. Invitations, notification emails and reminders are recorded as skipped. In-app notifications still work. Set SMTP_URL (for example smtps://user:pass@smtp.example.com:465) and EMAIL_FROM, then restart." },
    { name: "File storage", ok: st.configured, env: "STORAGE_DRIVER, STORAGE_DIR, DATA_ENCRYPTION_KEY", on: `${st.note}`, off: st.note },
    { name: "Encryption key for files and MFA secrets", ok: (process.env.DATA_ENCRYPTION_KEY ?? "").length >= 64, env: "DATA_ENCRYPTION_KEY",
      on: "A dedicated 256-bit key is set.", off: "DATA_ENCRYPTION_KEY is not set, so a key derived from SESSION_SECRET is used. Set a 64-character hex key before storing real data, and back it up separately from the database." },
    { name: "Sign-in", ok: true, env: "SESSION_SECRET, SESSION_TTL_HOURS",
      on: `Built-in email and password with optional TOTP authenticator MFA. Sessions expire after ${process.env.SESSION_TTL_HOURS ?? 12} hours of inactivity and can be revoked. Single sign-on (Google Workspace, Microsoft) is not connected in this release.`, off: "" },
    { name: "Background worker", ok: true, env: "None", on: "Run `npm run worker` as a separate process (or a cron calling it) so emails, reminders and low-stock alerts are processed.", off: "" },
    { name: "Payroll, accounting and GST filing", ok: false, env: "Not available", on: "", off: "No accounting or payroll provider is connected. Finance figures stay inside the workspace; export CSVs from Reports for your accountant." },
  ];
  return <div className="content">
    <PageHead title="Integrations" meta="What is connected, what isn't, and what each missing piece affects." />
    <SettingsTabs ctx={ctx} current="/settings/integrations" />
    <div className="grid g2">{items.map((i) => <Card key={i.name} title={i.name} actions={i.ok ? <Status s="ok" text="Configured" /> : <Status s="at_risk" text="Not configured" />}>
      <p style={{ marginTop: 0 }}>{i.ok ? i.on : i.off}</p><p className="subtle">Environment: <code>{i.env}</code></p></Card>)}</div>
  </div>;
}
