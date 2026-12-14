import { can, Ctx, isAdmin } from "./ctx";

export type NavItem = { href: string; label: string; icon: string; show: (ctx: Ctx) => boolean };

export const NAV: NavItem[] = [
  { href: "/", label: "Home", icon: "⌂", show: () => true },
  { href: "/my-work", label: "My Work", icon: "✓", show: () => true },
  { href: "/approvals", label: "Approvals", icon: "⇆", show: () => true },
  { href: "/people", label: "People", icon: "☺", show: (c) => c.modules.has("people") && can(c, "employees.read") },
  { href: "/projects", label: "Projects", icon: "▦", show: (c) => c.modules.has("projects") && can(c, "projects.read") },
  { href: "/crm", label: "Customers", icon: "◎", show: (c) => c.modules.has("crm") && can(c, "crm.read") },
  { href: "/purchasing", label: "Purchasing", icon: "⛟", show: (c) => c.modules.has("purchasing") && (can(c, "purchasing.read") || can(c, "purchasing.request")) },
  { href: "/finance", label: "Finance", icon: "₹", show: (c) => c.modules.has("finance") && (can(c, "finance.read") || true) },
  { href: "/documents", label: "Documents", icon: "▤", show: (c) => c.modules.has("documents") },
  { href: "/reports", label: "Reports", icon: "▥", show: (c) => can(c, "reports.company") || can(c, "finance.read") || can(c, "projects.manage") },
];
export const SETTINGS_NAV: NavItem = { href: "/settings", label: "Settings", icon: "⚙", show: (c) => isAdmin(c) || can(c, "users.manage") || can(c, "settings.manage") };

export const MOBILE_NAV = [
  { href: "/", label: "Home", icon: "⌂" },
  { href: "/my-work", label: "My Work", icon: "✓" },
  { href: "/approvals", label: "Approvals", icon: "⇆" },
  { href: "/more", label: "More", icon: "≡" },
];

/** Quick actions offered in the command palette, filtered by permission. */
export function quickActions(ctx: Ctx) {
  const a: { label: string; href: string }[] = [{ label: "New task", href: "/my-work?new=1" }];
  if (ctx.modules.has("attendance") && ctx.employee) a.push({ label: "Check in / out", href: "/my-work#attendance" });
  if (ctx.modules.has("hr") && ctx.employee) a.push({ label: "Request leave", href: "/people/leave/new" });
  if (ctx.modules.has("finance") && ctx.employee) a.push({ label: "Submit expense", href: "/finance/expenses/new" });
  if (ctx.modules.has("purchasing") && can(ctx, "purchasing.request")) a.push({ label: "New purchase request", href: "/purchasing/requests/new" });
  if (ctx.modules.has("purchasing") && can(ctx, "stores.receive")) a.push({ label: "Receive goods", href: "/purchasing/receive" });
  if (ctx.modules.has("projects") && can(ctx, "projects.manage")) a.push({ label: "New project", href: "/projects/new" });
  if (ctx.modules.has("crm") && can(ctx, "crm.write")) a.push({ label: "New opportunity", href: "/crm/opportunities/new" });
  if (ctx.modules.has("documents")) a.push({ label: "Upload document", href: "/documents?upload=1" });
  return a;
}
