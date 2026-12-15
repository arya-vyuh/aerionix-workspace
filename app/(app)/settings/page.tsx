import { redirect } from "next/navigation";
import { need } from "@/lib/page";
import { one } from "@/lib/db";
import { can, isAdmin } from "@/lib/ctx";
import { PageHead, Card } from "@/components/ui";
import { Form } from "@/components/client";
import { SettingsTabs, settingsItems } from "./tabs";
export const metadata = { title: "Settings" };
export default async function Page() {
  const ctx = await need();
  if (!(isAdmin(ctx) || can(ctx, "settings.manage"))) {
    const first = settingsItems(ctx)[0];
    if (first) redirect(first.href);
    redirect("/");
  }
  const c = await one(`select * from companies where id=$1`, [ctx.company.id]);
  return <div className="content">
    <PageHead title="Settings" meta={c.setup_completed_at ? undefined : <a className="link" href="/setup">Finish the setup wizard</a>} />
    <SettingsTabs ctx={ctx} current="/settings" />
    <div className="grid g2">
      <Card title="Brand and legal entity">
        <p className="muted" style={{ marginTop: 0 }}>The brand name appears in the app. The legal entity is printed on purchase orders and invoices. Existing POs keep the entity they were issued under.</p>
        <Form action="/api/settings/company" method="PATCH" initial={c} fields={[
          [{ name: "brand_name", label: "Brand name", required: true }, { name: "default_palette", label: "Default theme", type: "select", required: true, help: "Everyone starts on this theme and can pick their own under My profile.",
            options: [{ value: "aerionix", label: "Aerionix (black, ivory, gold)" }, { value: "graphite", label: "Graphite (neutral + brand colour)" }, { value: "midnight", label: "Midnight (deep blue)" }, { value: "contrast", label: "High contrast" }] }],
          { name: "brand_color", label: "Brand colour (used by the Graphite theme)", type: "color" },
          { name: "legal_name", label: "Legal entity name", required: true, full: true },
          { name: "legal_address", label: "Registered address", type: "textarea", full: true },
          [{ name: "gstin", label: "GSTIN" }, { name: "pan", label: "PAN" }]]} />
      </Card>
      <Card title="Regional defaults and attendance">
        <Form action="/api/settings/company" method="PATCH" initial={c} fields={[
          [{ name: "currency", label: "Currency", type: "select", required: true, options: [{ value: "INR", label: "INR (₹)" }] }, { name: "date_format", label: "Date format", type: "select", required: true, options: [{ value: "DD/MM/YYYY", label: "DD/MM/YYYY" }] }],
          { name: "timezone", label: "Time zone", type: "select", required: true, options: [{ value: "Asia/Kolkata", label: "Asia/Kolkata (IST)" }] },
          { name: "attendance_location_mode", label: "Location on check-in", type: "select", required: true, help: "Optional asks the browser for location; people can decline. Required blocks check-in without it.",
            options: [{ value: "off", label: "Off" }, { value: "optional", label: "Optional" }, { value: "required", label: "Required" }] }]} />
      </Card>
    </div>
  </div>;
}
