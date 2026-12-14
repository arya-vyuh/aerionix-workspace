import { need, usersOptions } from "@/lib/page";
import { q } from "@/lib/db";
import { PageHead, Card, Table } from "@/components/ui";
import { Form } from "@/components/client";
import { PolicyEditor } from "@/components/settings-client";
import { SettingsTabs, requireSetting } from "../tabs";
import { APPROVAL_KINDS, APPROVAL_KIND_MODULE, MODULES } from "@/lib/catalog";
import { date, label, todayIST } from "@/lib/format";
export const metadata = { title: "Approval settings" };
export default async function Page() {
  const ctx = await need(); requireSetting(ctx, "settings.manage");
  const policies = await q(`select p.kind, p.name, coalesce(json_agg(s order by s.step_no) filter (where s.id is not null), '[]') steps from approval_policies p left join approval_policy_steps s on s.policy_id=p.id where p.company_id=$1 group by p.id`, [ctx.company.id]);
  const roles = (await q(`select key, name from roles where company_id=$1 order by name`, [ctx.company.id])).map((r) => ({ value: r.key, label: r.name }));
  const users = await usersOptions(ctx);
  const dels = await q(`select d.*, f.name from_name, t.name to_name from delegations d join users f on f.id=d.from_user_id join users t on t.id=d.to_user_id where d.company_id=$1 and d.ends_on >= current_date order by d.starts_on`, [ctx.company.id]);
  return <div className="content">
    <PageHead title="Approval workflow" meta="One engine for every request type. Steps apply when the amount is at or above the threshold. Requesters never approve their own request; such a step moves to their manager or an administrator." />
    <SettingsTabs ctx={ctx} current="/settings/approvals" />
    <div className="grid g2">
      {APPROVAL_KINDS.map((k) => {
        const p = policies.find((x) => x.kind === k);
        const mod = MODULES.find((m) => m.key === APPROVAL_KIND_MODULE[k])!;
        return <Card key={k} title={`${label(k)} requests`} actions={!ctx.modules.has(mod.key) ? <span className="badge warn">{mod.name} is off</span> : undefined}>
          <PolicyEditor kind={k} roles={roles} users={users} initial={(p?.steps ?? []).map((s: any) => ({ name: s.name, min_amount: Number(s.min_amount), approver_type: s.approver_type, approver_role_key: s.approver_role_key, approver_user_id: s.approver_user_id }))} />
        </Card>;
      })}
    </div>
    <div className="split" style={{ marginTop: 16 }}>
      <Card title="Active and upcoming delegations">{dels.length === 0 ? <p className="muted">No delegations.</p> :
        <Table head={["From", "To", "Dates", "Note"]}>{dels.map((d) => <tr key={d.id}><td>{d.from_name}</td><td>{d.to_name}</td><td>{date(d.starts_on)} to {date(d.ends_on)}</td><td>{d.note ?? "—"}</td></tr>)}</Table>}</Card>
      <Card title="Delegate someone's approvals">
        <Form action="/api/settings/delegations" resetOnSuccess submitLabel="Save delegation" initial={{ starts_on: todayIST() }}
          fields={[{ name: "from_user_id", label: "Approvals of", type: "select", required: true, options: users }, { name: "to_user_id", label: "Delegate to", type: "select", required: true, options: users },
            [{ name: "starts_on", label: "From", type: "date", required: true }, { name: "ends_on", label: "Until", type: "date", required: true }], { name: "note", label: "Note" }]} />
      </Card>
    </div>
  </div>;
}
