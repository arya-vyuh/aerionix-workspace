import { Fragment } from "react";
import { need } from "@/lib/page";
import { q } from "@/lib/db";
import { PageHead, Card } from "@/components/ui";
import { Form } from "@/components/client";
import { SettingsTabs, requireSetting } from "../tabs";
import { permissionGroups } from "./groups";
import { inr } from "@/lib/format";
export const metadata = { title: "Roles and permissions" };
export default async function Page() {
  const ctx = await need(); requireSetting(ctx, "roles.manage");
  const roles = await q(`select r.*, (select count(distinct user_id)::int from user_roles ur where ur.role_id=r.id) holders from roles r where r.company_id=$1 order by r.is_system desc, r.name`, [ctx.company.id]);
  const groups = permissionGroups();
  return <div className="content">
    <PageHead title="Roles and permissions" meta="Every request is checked on the server against these permissions and the scope of each assignment. Pages, API, search, downloads and exports use the same check." />
    <SettingsTabs ctx={ctx} current="/settings/roles" />
    <div className="table-wrap">
      <table className="t matrix">
        <caption className="sr-only">Permission matrix: roles across, permissions down</caption>
        <thead><tr><th scope="col">Permission</th>{roles.map((r) => <th scope="col" key={r.id}><a href={`/settings/roles/${r.id}`}>{r.name}</a><div className="subtle">{r.holders} people</div></th>)}</tr></thead>
        <tbody>
          {groups.map((g) => <Fragment key={g.name}>
            <tr><th scope="rowgroup" colSpan={roles.length + 1} style={{ background: "var(--surface-2)" }}>{g.name}</th></tr>
            {g.perms.map((p) => <tr key={p.key}><th scope="row" style={{ fontWeight: 400 }}>{p.label}</th>
              {roles.map((r) => { const has = r.key === "super_admin" || r.permissions.includes(p.key); return <td key={r.id} style={{ textAlign: "center" }}>{has ? <span aria-label="Yes" title="Yes">✓</span> : <span aria-label="No" className="subtle">·</span>}</td>; })}</tr>)}
          </Fragment>)}
          <tr><th scope="row">Approval limit</th>{roles.map((r) => <td key={r.id} style={{ textAlign: "center" }}>{r.approval_limit == null ? "No limit" : inr(r.approval_limit)}</td>)}</tr>
        </tbody>
      </table>
    </div>
    <div style={{ marginTop: 16, maxWidth: 560 }}><Card title="Create a custom role">
      <Form action="/api/settings/roles" redirect="/settings/roles/{id}" submitLabel="Create role" fields={[{ name: "name", label: "Role name", required: true }, { name: "description", label: "Description" }]} />
    </Card></div>
  </div>;
}
