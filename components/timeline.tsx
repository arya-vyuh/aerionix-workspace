import { date } from "@/lib/format";

/** Simple accessible timeline (Gantt-style). Bars are also described in text. */
export function Timeline({ rows, from, to }: { rows: { id: string; label: string; href?: string; start?: string | null; end?: string | null; milestone?: boolean }[]; from: string; to: string }) {
  const t0 = new Date(from).getTime(), t1 = new Date(to).getTime();
  const span = Math.max(1, t1 - t0);
  const pct = (d: string) => Math.max(0, Math.min(100, ((new Date(d).getTime() - t0) / span) * 100));
  const today = pct(new Date().toISOString().slice(0, 10));
  return <div className="tl" role="table" aria-label={`Timeline from ${date(from)} to ${date(to)}`}>
    <div className="tl-row" role="row"><div className="tl-label subtle" role="columnheader">Item</div><div className="tl-track subtle" role="columnheader" style={{ display: "flex", justifyContent: "space-between", padding: "8px 10px", fontSize: 12 }}><span>{date(from)}</span><span>{date(to)}</span></div></div>
    {rows.map((r) => {
      const s = r.start ?? r.end, e = r.end ?? r.start;
      return <div className="tl-row" role="row" key={r.id}>
        <div className="tl-label" role="rowheader">{r.href ? <a href={r.href}>{r.label}</a> : r.label}</div>
        <div className="tl-track" role="cell">
          <span className="sr-only">{r.milestone ? `Milestone due ${date(e)}` : `${date(s)} to ${date(e)}`}</span>
          {s && e && <span aria-hidden="true" className={`tl-bar ${r.milestone ? "ms" : ""}`} style={{ left: `${pct(s)}%`, width: `${Math.max(1, pct(e) - pct(s))}%` }} />}
          {today > 0 && today < 100 && <span aria-hidden="true" className="tl-today" style={{ left: `${today}%` }} />}
        </div></div>;
    })}
  </div>;
}
