import { need, needModule, SP } from "@/lib/page";
import { q } from "@/lib/db";
import { can, projectScopeSql } from "@/lib/ctx";
import { Forbidden, PageHead, Card } from "@/components/ui";
import { PRForm } from "@/components/purchasing-client";
export const metadata = { title: "New purchase request" };
export default async function Page({ searchParams }: { searchParams: SP }) {
  const ctx = await need(); needModule(ctx, "purchasing");
  if (!can(ctx, "purchasing.request")) return <Forbidden what="purchase requests" />;
  const sp = await searchParams;
  const params: unknown[] = [ctx.company.id];
  const projects = ctx.modules.has("projects") ? await q(`select p.id, p.code, p.name from projects p where p.company_id=$1 and p.status not in ('completed','cancelled') and ${projectScopeSql(ctx, "p", params)} order by p.code`, params) : [];
  const parts = await q(`select id, sku, name, uom from parts where company_id=$1 order by sku`, [ctx.company.id]);
  return <div className="content" style={{ maxWidth: 820 }}>
    <PageHead title="New purchase request" crumbs={[{ href: "/purchasing", label: "Purchasing" }]} meta="Procurement will source quotes. Approval follows your company's purchase thresholds." />
    <div className="card"><PRForm defaultProject={sp.project} parts={parts.map((p) => ({ value: p.id, label: `${p.sku} · ${p.name}`, uom: p.uom, name: p.name }))} projects={projects.map((p) => ({ value: p.id, label: `${p.code} ${p.name}` }))} /></div>
  </div>;
}
