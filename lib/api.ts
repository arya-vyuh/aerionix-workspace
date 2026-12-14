import { NextRequest, NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { ApiError, Ctx, getCtx, requireModule } from "./ctx";
import { Db, one, q } from "./db";
import type { ModuleKey } from "./catalog";

type Handler<P> = (ctx: Ctx, req: NextRequest, params: P) => Promise<unknown>;

/** Wrap an API route: authenticate, CSRF/origin check, module gate, consistent errors. */
export function api<P = Record<string, string>>(handler: Handler<P>, opts: { module?: ModuleKey } = {}) {
  return async (req: NextRequest, ctxArg: { params: Promise<P> }) => {
    try {
      if (req.method !== "GET" && req.method !== "HEAD") checkOrigin(req);
      const ctx = await getCtx();
      if (!ctx) throw new ApiError(401, "Your session has expired. Please sign in again.");
      if (opts.module) requireModule(ctx, opts.module);
      const params = (await ctxArg?.params) ?? ({} as P);
      const out = await handler(ctx, req, params);
      if (out instanceof Response) return out;
      return NextResponse.json(out ?? { ok: true });
    } catch (e) {
      return errorResponse(e);
    }
  };
}

export function checkOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (origin) {
    let oh: string;
    try { oh = new URL(origin).host; } catch { throw new ApiError(403, "Bad origin"); }
    if (oh !== host) throw new ApiError(403, "Cross-site request blocked");
  } else if (req.headers.get("x-aerionix-client") !== "1") {
    // non-browser clients must send the explicit client header
    throw new ApiError(403, "Missing client header");
  }
}

export function errorResponse(e: unknown) {
  if (e instanceof ApiError) return NextResponse.json({ error: e.message, fields: e.fields }, { status: e.status });
  if (e instanceof ZodError) {
    const fields: Record<string, string> = {};
    for (const i of e.issues) fields[i.path.join(".")] = i.message;
    return NextResponse.json({ error: "Please fix the highlighted fields.", fields }, { status: 422 });
  }
  const pg = e as any;
  if (pg?.code === "23505") return NextResponse.json({ error: "That record already exists (duplicate)." , detail: pg.constraint }, { status: 409 });
  if (pg?.code === "23514") return NextResponse.json({ error: "That change would break a rule on this record (e.g. negative stock or over-receipt).", detail: pg.constraint }, { status: 409 });
  if (pg?.code === "22P02") return NextResponse.json({ error: "Not found" }, { status: 404 });
  console.error(e);
  return NextResponse.json({ error: "Something went wrong on our side. The error was logged." }, { status: 500 });
}

export async function body<T extends z.ZodTypeAny>(req: NextRequest, schema: T): Promise<z.infer<T>> {
  let json: unknown;
  try { json = await req.json(); } catch { throw new ApiError(400, "Invalid JSON body"); }
  return schema.parse(json);
}

export const notFound = (what = "Record") => new ApiError(404, `${what} not found or you don't have access.`);

// ---------- audit, activity, notifications ----------
export async function audit(db: Db, ctx: Ctx | null, entityType: string, entityId: string | null, action: string, changes?: unknown, companyId?: string) {
  await q(`insert into audit_log(company_id, actor_id, entity_type, entity_id, action, changes, ip) values ($1,$2,$3,$4,$5,$6,$7)`,
    [companyId ?? ctx?.company.id ?? null, ctx?.user.id ?? null, entityType, entityId, action, changes ? JSON.stringify(changes) : null, ctx?.ip ?? null], db);
}

export async function activity(db: Db, ctx: Ctx, projectId: string | null, entityType: string, entityId: string | null, summary: string, link?: string) {
  await q(`insert into activity(company_id, project_id, entity_type, entity_id, actor_id, summary, link) values ($1,$2,$3,$4,$5,$6,$7)`,
    [ctx.company.id, projectId, entityType, entityId, ctx.user.id, summary, link ?? null], db);
}

export async function notify(db: Db, companyId: string, userIds: (string | null | undefined)[], n: { kind: string; title: string; body?: string; link?: string }, opts: { email?: boolean; exclude?: string } = {}) {
  const ids = [...new Set(userIds.filter((x): x is string => !!x && x !== opts.exclude))];
  for (const uid of ids) {
    await q(`insert into notifications(company_id,user_id,kind,title,body,link) values ($1,$2,$3,$4,$5,$6)`,
      [companyId, uid, n.kind, n.title, n.body ?? null, n.link ?? null], db);
    if (opts.email !== false) {
      await q(`insert into jobs(company_id, kind, payload) values ($1,'email.notification',$2)`,
        [companyId, JSON.stringify({ user_id: uid, title: n.title, body: n.body ?? "", link: n.link ?? "" })], db);
    }
  }
}

/** Idempotency: return stored response if this key was already processed for this scope. */
export async function idempotent<T>(db: Db, ctx: Ctx, scope: string, key: string | null | undefined, fn: () => Promise<T>): Promise<T> {
  if (!key) throw new ApiError(400, "Missing Idempotency-Key header");
  const ins = await one(`insert into idempotency_keys(company_id, key, user_id, scope) values ($1,$2,$3,$4)
                         on conflict do nothing returning key`, [ctx.company.id, key, ctx.user.id, scope], db);
  if (!ins) {
    const prev = await one(`select response from idempotency_keys where company_id=$1 and scope=$2 and key=$3 for update`, [ctx.company.id, scope, key], db);
    return { ...(prev?.response ?? {}), replayed: true } as T;
  }
  const res = await fn();
  await q(`update idempotency_keys set response=$4 where company_id=$1 and scope=$2 and key=$3`, [ctx.company.id, scope, key, JSON.stringify(res)], db);
  return res;
}

export const idemKey = (req: NextRequest) => req.headers.get("idempotency-key");

export const zId = z.string().uuid();
export const zMoney = z.coerce.number().finite().min(0).max(1e12);
export const zDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date");
export const zOptDate = z.union([zDate, z.literal("").transform(() => null), z.null()]).optional();
export const zOptId = z.union([zId, z.literal("").transform(() => null), z.null()]).optional();
export const zOptText = z.union([z.string().max(5000), z.null()]).optional().transform((v) => (v === "" ? null : v));
