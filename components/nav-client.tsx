"use client";
import { usePathname } from "next/navigation";

// Line icons (24px grid, 1.75 stroke), chosen by route.
const ICONS: Record<string, React.ReactNode> = {
  "/": <><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20h14V9.5" /><path d="M10 20v-6h4v6" /></>,
  "/my-work": <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="m8.5 12 2.5 2.5 4.5-5" /></>,
  "/approvals": <><path d="M4 12a8 8 0 0 1 14-5.3L20 9" /><path d="M20 4v5h-5" /><path d="M20 12a8 8 0 0 1-14 5.3L4 15" /><path d="M4 20v-5h5" /></>,
  "/people": <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><circle cx="17.5" cy="9" r="2.5" /><path d="M17 14.5a5 5 0 0 1 4.5 5" /></>,
  "/projects": <><rect x="3" y="4" width="5" height="16" rx="1.5" /><rect x="9.5" y="4" width="5" height="11" rx="1.5" /><rect x="16" y="4" width="5" height="7" rx="1.5" /></>,
  "/crm": <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4.5" /><circle cx="12" cy="12" r="0.8" /></>,
  "/purchasing": <><path d="M3 6h11v10H3z" /><path d="M14 9h4l3 3.5V16h-7" /><circle cx="7" cy="18" r="2" /><circle cx="17" cy="18" r="2" /></>,
  "/finance": <><path d="M7 5h10M7 9h10" /><path d="M7 9c6 0 6 5 0 5l7 6" /></>,
  "/documents": <><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4" /><path d="M9 12h6M9 16h6" /></>,
  "/reports": <><path d="M4 20V4" /><path d="M4 20h16" /><path d="M8 16v-5M12 16V8M16 16v-3" /></>,
  "/settings": <><circle cx="12" cy="12" r="3" /><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8" /></>,
  "/me": <><circle cx="12" cy="8.5" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></>,
  "/more": <><path d="M4 7h16M4 12h16M4 17h16" /></>,
  pin: <path d="m12 4 2.3 4.9 5.2.7-3.8 3.7.9 5.3L12 16.1 7.4 18.6l.9-5.3L4.5 9.6l5.2-.7z" />,
};
export function NavIcon({ href }: { href: string }) {
  return <svg className="icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{ICONS[href] ?? ICONS.pin}</svg>;
}

export function NavLinks({ items, className, label }: { items: { href: string; label: string; icon?: string; count?: number }[]; className?: string; label?: string }) {
  const path = usePathname() ?? "/";
  const active = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));
  return <nav className={className ?? "nav"} aria-label={label ?? "Main"}>
    {items.map((i) => <a key={i.href} href={i.href} aria-current={active(i.href) ? "page" : undefined}>
      <NavIcon href={i.href} /><span>{i.label}</span>
      {i.count ? <span className="count" aria-label={`${i.count} waiting`}>{i.count}</span> : null}</a>)}
  </nav>;
}
