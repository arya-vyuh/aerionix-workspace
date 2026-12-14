import { redirect, notFound } from "next/navigation";
import { getCtx, Ctx } from "./ctx";
import type { ModuleKey } from "./catalog";
import { q } from "./db";

/** For server pages: require a signed-in user. */
export async function need(): Promise<Ctx> {
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  return ctx;
}
/** A disabled module behaves as if the page doesn't exist. */
export function needModule(ctx: Ctx, m: ModuleKey) { if (!ctx.modules.has(m)) notFound(); }

export async function usersOptions(ctx: Ctx) {
  return (await q(`select id, name from users where company_id=$1 and status<>'disabled' order by name`, [ctx.company.id])).map((u) => ({ value: u.id, label: u.name }));
}
export async function deptOptions(ctx: Ctx) {
  return (await q(`select id, name from departments where company_id=$1 order by name`, [ctx.company.id])).map((d) => ({ value: d.id, label: d.name }));
}
export async function pinned(ctx: Ctx, path: string) {
  return (await q(`select 1 from pins where user_id=$1 and path=$2`, [ctx.user.id, path])).length > 0;
}
export type SP = Promise<Record<string, string | undefined>>;
export const qsOf = (sp: Record<string, string | undefined>) => new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]).toString();
