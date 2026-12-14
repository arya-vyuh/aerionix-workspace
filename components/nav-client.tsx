"use client";
import { usePathname } from "next/navigation";

export function NavLinks({ items, className }: { items: { href: string; label: string; icon: string; count?: number }[]; className?: string }) {
  const path = usePathname() ?? "/";
  const active = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));
  return <nav className={className ?? "nav"} aria-label="Main">
    {items.map((i) => <a key={i.href} href={i.href} aria-current={active(i.href) ? "page" : undefined}>
      <span aria-hidden="true" style={{ width: 16, textAlign: "center" }}>{i.icon}</span><span>{i.label}</span>
      {i.count ? <span className="count" aria-label={`${i.count} waiting`}>{i.count}</span> : null}</a>)}
  </nav>;
}
