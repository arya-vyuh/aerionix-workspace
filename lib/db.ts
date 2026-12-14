import { Pool, PoolClient, QueryResultRow } from "pg";

const g = globalThis as unknown as { __pool?: Pool };

export function pool(): Pool {
  if (!g.__pool) {
    g.__pool = new Pool({
      connectionString: process.env.DATABASE_URL ?? "postgres://postgres@localhost:5432/aerionix",
      max: 10,
    });
    // numeric -> number for app use (amounts are kept to 2-4 dp; safe below 2^53)
    g.__pool.on("connect", () => {});
  }
  return g.__pool;
}

import { types } from "pg";
types.setTypeParser(1700, (v) => (v === null ? null : Number(v))); // numeric
types.setTypeParser(20, (v) => (v === null ? null : Number(v))); // int8
types.setTypeParser(1082, (v) => v); // date stays 'YYYY-MM-DD'

export type Db = Pick<PoolClient, "query">;

export async function q<T extends QueryResultRow = any>(text: string, params: unknown[] = [], db: Db = pool()): Promise<T[]> {
  const r = await db.query<T>(text, params as any[]);
  return r.rows;
}

export async function one<T extends QueryResultRow = any>(text: string, params: unknown[] = [], db: Db = pool()): Promise<T | null> {
  const r = await db.query<T>(text, params as any[]);
  return r.rows[0] ?? null;
}

/** Run fn inside a transaction. Serialization or deadlock errors are retried. */
export async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const c = await pool().connect();
    try {
      await c.query("begin");
      const res = await fn(c);
      await c.query("commit");
      return res;
    } catch (e: any) {
      await c.query("rollback").catch(() => {});
      if ((e?.code === "40001" || e?.code === "40P01") && attempt < 3) continue;
      throw e;
    } finally {
      c.release();
    }
  }
}

export async function nextNumber(c: Db, companyId: string, name: string, prefix: string): Promise<string> {
  const r = await one<{ value: number }>(
    `insert into sequences(company_id,name,value) values ($1,$2,1)
     on conflict (company_id,name) do update set value = sequences.value + 1 returning value`,
    [companyId, name], c);
  const year = new Date().getFullYear();
  return `${prefix}-${year}-${String(r!.value).padStart(4, "0")}`;
}
