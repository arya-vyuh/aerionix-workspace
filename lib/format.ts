const TZ = "Asia/Kolkata";

export function inr(n: number | null | undefined, opts: { decimals?: number } = {}) {
  if (n == null || Number.isNaN(Number(n))) return "—";
  const d = opts.decimals ?? 2;
  return "₹" + Number(n).toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d });
}
export function inrShort(n: number | null | undefined) {
  if (n == null) return "—";
  const v = Number(n), a = Math.abs(v);
  if (a >= 1e7) return `₹${(v / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `₹${(v / 1e5).toFixed(2)} L`;
  return inr(v, { decimals: 0 });
}
export function qty(n: number | null | undefined) {
  if (n == null) return "—";
  return Number(n).toLocaleString("en-IN", { maximumFractionDigits: 3 });
}
/** DD/MM/YYYY from a Date, ISO string, or 'YYYY-MM-DD'. */
export function date(v: string | Date | null | undefined) {
  if (!v) return "—";
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) { const [y, m, d] = v.split("-"); return `${d}/${m}/${y}`; }
  const dt = new Date(v);
  return dt.toLocaleDateString("en-GB", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric" });
}
export function dateTime(v: string | Date | null | undefined) {
  if (!v) return "—";
  const dt = new Date(v);
  return `${date(dt)} ${dt.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" })}`;
}
export function time(v: string | Date | null | undefined) {
  if (!v) return "—";
  return new Date(v).toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
}
/** Today's date in IST as YYYY-MM-DD. */
export function todayIST(d = new Date()) {
  return d.toLocaleDateString("en-CA", { timeZone: TZ });
}
export function minutes(m: number | null | undefined) {
  if (m == null) return "—";
  const h = Math.floor(m / 60), mm = Math.round(m % 60);
  return `${h}h ${String(mm).padStart(2, "0")}m`;
}
export function rel(v: string | Date) {
  const s = (Date.now() - new Date(v).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return date(v);
}
export const label = (s: string | null | undefined) => (s ? s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()) : "—");
export const initials = (n: string) => n.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
