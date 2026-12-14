import { randomUUID } from "node:crypto";
import { Client as Pg } from "pg";
export const BASE = process.env.BASE_URL ?? "http://localhost:3100";
export const PW = "demo-pass-2026";

/** HTTP client that behaves like the browser UI: session cookie + same-origin header. */
export class User {
  cookie = "";
  constructor(public email: string) {}
  static async login(email: string) { const u = new User(email); await u.signIn(); return u; }
  async signIn() {
    const r = await fetch(`${BASE}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json", origin: BASE }, body: JSON.stringify({ email: this.email, password: PW }) });
    if (!r.ok) throw new Error(`login ${this.email} failed ${r.status} ${await r.text()}`);
    this.cookie = (r.headers.getSetCookie?.() ?? [r.headers.get("set-cookie") ?? ""]).map((c) => c.split(";")[0]).join("; ");
  }
  async req(method: string, path: string, body?: unknown, opts: { idem?: string; raw?: boolean } = {}) {
    const headers: Record<string, string> = { cookie: this.cookie, origin: BASE };
    if (body !== undefined) headers["content-type"] = "application/json";
    if (opts.idem) headers["idempotency-key"] = opts.idem;
    const r = await fetch(`${BASE}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
    const text = await r.text();
    let json: any = null; try { json = JSON.parse(text); } catch {}
    return { status: r.status, json, text, headers: r.headers };
  }
  get = (p: string) => this.req("GET", p);
  post = (p: string, b?: unknown, idem?: string) => this.req("POST", p, b ?? {}, { idem });
  patch = (p: string, b: unknown) => this.req("PATCH", p, b);
  page = async (p: string) => { const r = await this.req("GET", p); return r; };
}
export const key = () => randomUUID();
export async function db() { const c = new Pg({ connectionString: process.env.DATABASE_URL }); await c.connect(); return c; }
export async function val(sql: string, params: unknown[] = []) { const c = await db(); try { const r = await c.query(sql, params as any[]); return r.rows[0]; } finally { await c.end(); } }
