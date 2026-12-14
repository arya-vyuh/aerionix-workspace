import { redirect } from "next/navigation";
import { getCtx } from "@/lib/ctx";
import { NAV, SETTINGS_NAV, MOBILE_NAV, quickActions } from "@/lib/nav";
import { one, q } from "@/lib/db";
import { INBOX_SQL } from "@/lib/approvals";
import { NavLinks } from "@/components/nav-client";
import { CommandPalette, NotificationBell, ThemeToggle } from "@/components/client";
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
        <div className="brand"><span className="brand-mark" aria-hidden="true">{ctx.company.brand_name[0]}</span><span>{ctx.company.brand_name}</span></div>
        <NavLinks items={items} />
        {pins.length > 0 && <><div className="nav-section" id="pins-h">Pinned</div><NavLinks items={pins.map((p) => ({ href: p.path, label: p.label, icon: "★" }))} /></>}
        <div style={{ marginTop: "auto" }}>
          {showSettings && <NavLinks items={[{ href: "/settings", label: "Settings", icon: "⚙" }]} />}
          <NavLinks items={[{ href: "/me", label: ctx.user.name, icon: "☺" }]} />
        </div>
      </aside>
      <div className="main">
        {ctx.company.is_demo && <div className="demo-banner" role="note">Demo workspace: all records here are fictional sample data, kept separate from live company records.</div>}
        <div className="topbar">
          <CommandPalette actions={quickActions(ctx)} />
          <div style={{ marginLeft: "auto" }} className="btn-row">
            <NotificationBell initialCount={unread.n} />
            <ThemeToggle initial={ctx.user.theme} />
            <LogoutButton className="btn ghost sm hide-mobile" />
          </div>
        </div>
        {!ctx.company.setup_completed_at && showSettings && <div className="alert info" style={{ margin: "12px 24px 0" }}>Setup isn't finished. <a className="link" href="/setup">Continue the setup wizard</a>.</div>}
        <main id="main" tabIndex={-1}>{children}</main>
      </div>
      <NavLinks className="mobile-nav" items={MOBILE_NAV.map((m) => ({ ...m, count: m.href === "/approvals" ? inbox.n : undefined }))} />
    </div>
  );
}
