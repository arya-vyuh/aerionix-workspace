import { z } from "zod";
import { api, body } from "@/lib/api";
import { one, q, tx } from "@/lib/db";
import { ApiError } from "@/lib/ctx";
import { requireAdmin } from "@/lib/admin";
import { inviteUser } from "@/lib/services/users";

/** Parse CSV (RFC 4180-ish: quotes, commas, newlines in quotes). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cell = ""; let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else inQ = false; } else cell += ch; }
    else if (ch === '"') inQ = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell); cell = ""; if (row.some((c) => c.trim())) rows.push(row); row = []; }
    else cell += ch;
  }
  row.push(cell); if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}

const ROLE_KEYS = ["super_admin", "management", "hr_manager", "dept_manager", "employee", "procurement", "stores", "finance", "sales"];
/** Preview (commit=false) validates every row and reports row-level errors; commit=true saves only if there are no errors. */
export const POST = api(async (ctx, req) => {
  requireAdmin(ctx, "users.manage");
  const b = await body(req, z.object({ csv: z.string().max(500_000), commit: z.boolean().default(false) }));
  const rows = parseCsv(b.csv);
  if (rows.length < 2) throw new ApiError(422, "The file needs a header row and at least one person.");
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const need = ["name", "email"];
  const missing = need.filter((n) => !head.includes(n));
  if (missing.length) throw new ApiError(422, `Missing column(s): ${missing.join(", ")}. Expected: name, email, title, department, manager_email, roles, start_date (DD/MM/YYYY).`);
  const depts = new Map((await q(`select id, lower(name) n from departments where company_id=$1`, [ctx.company.id])).map((d) => [d.n, d.id]));
  const existing = new Set((await q(`select email from users`)).map((u) => u.email));
  const fileEmails = new Set((rows.slice(1)).map((r) => (r[head.indexOf("email")] ?? "").trim().toLowerCase()));
  const seen = new Set<string>();
  const preview = rows.slice(1).map((r, i) => {
    const get = (k: string) => (head.includes(k) ? (r[head.indexOf(k)] ?? "").trim() : "");
    const errors: string[] = [];
    const email = get("email").toLowerCase();
    if (!get("name")) errors.push("Name is empty");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) errors.push("Email is not valid");
    else if (existing.has(email)) errors.push("Email already has an account");
    else if (seen.has(email)) errors.push("Email appears twice in the file");
    seen.add(email);
    const dept = get("department");
    if (dept && !depts.has(dept.toLowerCase())) errors.push(`Unknown department "${dept}"`);
    const mgr = get("manager_email").toLowerCase();
    if (mgr && !existing.has(mgr) && !fileEmails.has(mgr)) errors.push(`Manager ${mgr} not found`);
    const roles = get("roles").split(/[;|]/).map((x) => x.trim().toLowerCase().replace(/\s+/g, "_")).filter(Boolean);
    const bad = roles.filter((x) => !ROLE_KEYS.includes(x));
    if (bad.length) errors.push(`Unknown role(s): ${bad.join(", ")}`);
    let start: string | null = null;
    const sd = get("start_date");
    if (sd) { const m = sd.match(/^(\d{2})\/(\d{2})\/(\d{4})$/); if (!m) errors.push("Start date must be DD/MM/YYYY"); else start = `${m[3]}-${m[2]}-${m[1]}`; }
    return { row: i + 2, name: get("name"), email, title: get("title") || null, department: dept || null, department_id: dept ? depts.get(dept.toLowerCase()) ?? null : null, manager_email: mgr || null, roles, start_date: start, errors };
  });
  const errorCount = preview.filter((p) => p.errors.length).length;
  if (!b.commit) return { preview, errorCount, total: preview.length };
  if (errorCount) throw new ApiError(422, `${errorCount} row(s) have errors. Fix them and preview again; nothing was saved.`);
  // managers first so manager_email resolves
  const ordered = [...preview].sort((a, b2) => (preview.some((p) => p.manager_email === a.email) ? -1 : 0) - (preview.some((p) => p.manager_email === b2.email) ? -1 : 0));
  const res = await tx(async (c) => { const out = []; for (const p of ordered) out.push(await inviteUser(c, ctx, p)); return out; });
  void one;
  return { created: res.length };
});
