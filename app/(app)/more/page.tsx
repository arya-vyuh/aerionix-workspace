import { need } from "@/lib/page";
import { NAV, SETTINGS_NAV, quickActions } from "@/lib/nav";
import { PageHead } from "@/components/ui";
import { NavIcon } from "@/components/nav-client";
import { LogoutButton } from "@/components/logout";
export const metadata = { title: "More" };
/** Mobile "More" menu: every section and quick action the person can use. */
export default async function Page() {
  const ctx = await need();
  const items = NAV.filter((n) => n.show(ctx) && !["/", "/my-work", "/approvals"].includes(n.href));
  return <div className="content narrow">
    <PageHead title="More" />
    <nav aria-label="All sections"><ul className="menu-list">
      {items.map((n) => <li key={n.href}><a href={n.href}><NavIcon href={n.href} /> {n.label}</a></li>)}
      {SETTINGS_NAV.show(ctx) && <li><a href="/settings"><NavIcon href="/settings" /> Settings</a></li>}
      <li><a href="/me"><NavIcon href="/me" /> My profile</a></li>
    </ul></nav>
    <h2 style={{ marginTop: 24 }}>Quick actions</h2>
    <ul className="menu-list">{quickActions(ctx).map((a) => <li key={a.href}><a href={a.href}>{a.label}</a></li>)}</ul>
    <div style={{ marginTop: 24 }}><LogoutButton className="btn" /></div>
  </div>;
}
