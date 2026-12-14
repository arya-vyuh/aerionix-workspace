import React from "react";
import { label } from "@/lib/format";

export function PageHead({ title, meta, crumbs, actions }: { title: React.ReactNode; meta?: React.ReactNode; crumbs?: { href: string; label: string }[]; actions?: React.ReactNode }) {
  return (
    <header className="page-head">
      <div>
        {crumbs && <nav aria-label="Breadcrumb" className="crumbs">{crumbs.map((c, i) => <span key={c.href}>{i > 0 && " / "}<a href={c.href}>{c.label}</a></span>)}</nav>}
        <h1>{title}</h1>
        {meta && <div className="meta">{meta}</div>}
      </div>
      {actions && <div className="btn-row">{actions}</div>}
    </header>);
}

const TONE: Record<string, string> = {
  active: "ok", approved: "ok", done: "ok", received: "ok", paid: "ok", won: "ok", completed: "ok", on_track: "ok", hired: "ok", issued: "info", open: "info",
  pending: "warn", pending_approval: "warn", in_review: "warn", partially_received: "warn", partially_paid: "warn", at_risk: "warn", in_progress: "info", sourcing: "info", submitted: "info", evaluating: "info", ordered: "info", selected: "ok", onboarding: "info", notice: "warn",
  rejected: "bad", blocked: "bad", off_track: "bad", lost: "bad", cancelled: "bad", void: "bad", overdue: "bad", failed: "bad", exited: "", withdrawn: "", draft: "", todo: "", closed: "",
  ok: "ok", queued: "info", running: "info", sent: "ok", skipped: "warn", invited: "info", disabled: "bad", reimbursed: "ok", on_hold: "warn"
};
export function Status({ s, text }: { s: string | null | undefined; text?: string }) {
  if (!s) return <span className="subtle">—</span>;
  return <span className={`badge ${TONE[s] ?? ""}`}>{text ?? label(s)}</span>;
}

export function Empty({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return <div className="empty"><h3>{title}</h3>{children && <p>{children}</p>}{action}</div>;
}

export function Kpi({ label, value, hint, href }: { label: string; value: React.ReactNode; hint?: React.ReactNode; href: string }) {
  return <a className="kpi" href={href}><div className="label">{label}</div><div className="value">{value}</div>{hint && <div className="hint">{hint}</div>}</a>;
}

export function Card({ title, actions, children, id }: { title?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; id?: string }) {
  return <section className="card" id={id} aria-labelledby={id ? `${id}-h` : undefined}>
    {(title || actions) && <div className="card-head">{title && <h2 id={id ? `${id}-h` : undefined}>{title}</h2>}{actions && <div className="btn-row">{actions}</div>}</div>}
    {children}
  </section>;
}

export function Table({ head, children, foot, caption }: { head: React.ReactNode[]; children: React.ReactNode; foot?: React.ReactNode; caption?: string }) {
  return <div className="table-wrap"><table className="t">
    {caption && <caption className="sr-only">{caption}</caption>}
    <thead><tr>{head.map((h, i) => <th key={i} scope="col" className={typeof h === "string" && h.startsWith("#") ? "num" : undefined}>{typeof h === "string" ? h.replace(/^#/, "") : h}</th>)}</tr></thead>
    <tbody>{children}</tbody>{foot && <tfoot>{foot}</tfoot>}</table></div>;
}

export function Tabs({ items, current }: { items: { href: string; label: string; count?: number }[]; current: string }) {
  return <nav className="tabs" aria-label="Sections">{items.map((t) => <a key={t.href} href={t.href} aria-current={t.href === current ? "page" : undefined}>{t.label}{t.count != null ? ` (${t.count})` : ""}</a>)}</nav>;
}

export function Forbidden({ what }: { what?: string }) {
  return <div className="content"><div className="alert bad" role="alert"><strong>You don't have access{what ? ` to ${what}` : ""}.</strong> If you need it, ask your admin to adjust your role.</div></div>;
}

export function Bar({ label: l, value, max, text, over }: { label: string; value: number; max: number; text: string; over?: boolean }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return <div className="bar-row"><span>{l}</span><span className="bar-track" role="img" aria-label={`${l}: ${text}`}><span className={`bar-fill ${over ? "over" : ""}`} style={{ width: `${pct}%`, display: "block" }} /></span><span className="num">{text}</span></div>;
}
