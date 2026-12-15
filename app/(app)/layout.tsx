import { redirect } from "next/navigation";
import { getCtx } from "@/lib/ctx";
import { NAV, SETTINGS_NAV, MOBILE_NAV, quickActions } from "@/lib/nav";
import { one, q } from "@/lib/db";
import { INBOX_SQL } from "@/lib/approvals";
import { NavLinks } from "@/components/nav-client";
import { CommandPalette, NotificationBell, ThemePicker } from "@/components/client";
import { LogoutButton } from "@/components/logout";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  if (!ctx.company.setup_completed_at && ctx.roleKeys.includes("super_admin")) {
    // first-run wizard is reachable from /setup; banner shown below
  }
  const [unread, pins, inbox] = await Promise.all([
    one(`select count(*)::int n from notifications where user_id=$1 and read_at is null`, [ctx.user.id]),
    q(`select path, label from pins where user_id=$1 order by position, label`, [ctx.user.id]),
    one(`select count(*)::int n from (${INBOX_SQL}) x`, [ctx.company.id, ctx.user.id]),
  ]);
  const items = NAV.filter((n) => n.show(ctx)).map((n) => ({ href: n.href, label: n.label, icon: n.icon, count: n.href === "/approvals" ? inbox.n : undefined }));
  const showSettings = SETTINGS_NAV.show(ctx);
  return (
    <div className="shell">
      <a className="skip" href="#main">Skip to content</a>
      <aside className="sidebar" aria-label="Sidebar">
        <a className="brand" href="/" style={{ textDecoration: "none", color: "inherit" }}>
          {ctx.company.brand_name.toLowerCase() === "aerionix"
            ? <><img src="/brand/aerionix-logo.webp" alt="Aerionix" width={155} height={22} /><span className="sr-only">Workspace home</span></>
            : <><span className="brand-mark" aria-hidden="true">{ctx.company.brand_name[0]}</span><span>{ctx.company.brand_name}</span></>}
        </a>
        <NavLinks items={items} />
        {pins.length > 0 && <><div className="nav-section" id="pins-h">Pinned</div><NavLinks label="Pinned" items={pins.map((p) => ({ href: p.path, label: p.label }))} /></>}
        <div style={{ marginTop: "auto" }}>
          {showSettings && <NavLinks label="Administration" items={[{ href: "/settings", label: "Settings" }]} />}
          <NavLinks label="Account" items={[{ href: "/me", label: ctx.user.name }]} />
        </div>
      </aside>
      <div className="main">
        {ctx.company.is_demo && <div className="demo-banner" role="note">Demo workspace: all records here are fictional sample data, kept separate from live company records.</div>}
        <div className="topbar">
          <CommandPalette actions={quickActions(ctx)} />
          <div style={{ marginLeft: "auto" }} className="btn-row">
            <NotificationBell initialCount={unread.n} />
            <ThemePicker mode={ctx.user.theme} palette={ctx.user.palette} companyDefault={ctx.company.default_palette} />
            <LogoutButton className="btn ghost sm hide-mobile" />
          </div>
        </div>
        {!ctx.company.setup_completed_at && showSettings && <div className="alert info" style={{ margin: "12px 24px 0" }}>Setup isn't finished. <a className="link" href="/setup">Continue the setup wizard</a>.</div>}
        <main id="main" tabIndex={-1}>{children}</main>
      </div>
      <NavLinks className="mobile-nav" label="Mobile" items={MOBILE_NAV.map((m) => ({ ...m, count: m.href === "/approvals" ? inbox.n : undefined }))} />
    </div>
  );
}
