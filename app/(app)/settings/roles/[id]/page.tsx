import { notFound } from "next/navigation";
import { need } from "@/lib/page";
import { q, one } from "@/lib/db";
import { PageHead, Card, Table } from "@/components/ui";
import { RoleEditor } from "@/components/settings-client";
import { SettingsTabs, requireSetting } from "../../tabs";
import { permissionGroups } from "../groups";
import { label } from "@/lib/format";
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await need(); requireSetting(ctx, "roles.manage");
  const { id } = await params;
  const r = await one(`select * from roles where id=$1 and company_id=$2`, [id, ctx.company.id]).catch(() => null);
  if (!r) notFound();
  const holders = await q(`select u.id, u.name, ur.scope_type, coalesce(d.name, p.code) scope_name from user_roles ur join users u on u.id=ur.user_id left join departments d on d.id=ur.scope_id left join projects p on p.id=ur.scope_id where ur.role_id=$1 order by u.name`, [id]);
  return <div className="content">
    <PageHead title={r.name} crumbs={[{ href: "/settings/roles", label: "Roles" }]} meta={r.description} />
    <SettingsTabs ctx={ctx} current="/settings/roles" />
    <div className="split">
      <Card title="Permissions"><RoleEditor id={id} groups={permissionGroups()} initial={r.permissions} limit={r.approval_limit == null ? null : Number(r.approval_limit)} locked={r.key === "super_admin"} /></Card>
      <Card title={`People with this role (${holders.length})`}>{holders.length === 0 ? <p className="muted">No one yet. Assign roles from a user's page.</p> :
        <Table head={["Person", "Scope"]}>{holders.map((h, i) => <tr key={h.id + i}><td><a href={`/settings/users/${h.id}`}>{h.name}</a></td><td>{label(h.scope_type)}{h.scope_name ? `: ${h.scope_name}` : ""}</td></tr>)}</Table>}</Card>
    </div>
  </div>;
}
