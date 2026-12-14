import { notFound } from "next/navigation";
import { Tabs } from "@/components/ui";
import { can, Ctx, isAdmin } from "@/lib/ctx";

const adminOr = (ctx: Ctx, p: string) => isAdmin(ctx) || can(ctx, p);

export function settingsItems(ctx: Ctx) {
  const items: { href: string; label: string }[] = [];
  if (adminOr(ctx, "settings.manage")) items.push({ href: "/settings", label: "Company" }, { href: "/settings/modules", label: "Modules" });
  if (adminOr(ctx, "users.manage")) items.push({ href: "/settings/users", label: "Users" }, { href: "/settings/import", label: "Import" });
  if (adminOr(ctx, "roles.manage")) items.push({ href: "/settings/roles", label: "Roles & permissions" });
  if (adminOr(ctx, "settings.manage")) items.push({ href: "/settings/departments", label: "Departments" }, { href: "/settings/approvals", label: "Approvals" });
  if (adminOr(ctx, "audit.read")) items.push({ href: "/settings/audit", label: "Audit log" });
  if (adminOr(ctx, "jobs.manage")) items.push({ href: "/settings/jobs", label: "Jobs & email" });
  if (adminOr(ctx, "settings.manage")) items.push({ href: "/settings/integrations", label: "Integrations" });
  return items;
}
/** Settings pages 404 for people without the matching admin permission. */
export function requireSetting(ctx: Ctx, perm: string) { if (!adminOr(ctx, perm)) notFound(); }
export function SettingsTabs({ ctx, current }: { ctx: Ctx; current: string }) {
  return <Tabs items={settingsItems(ctx)} current={current} />;
}
