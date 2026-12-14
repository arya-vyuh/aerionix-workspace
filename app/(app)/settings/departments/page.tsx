import { need, usersOptions } from "@/lib/page";
import { q } from "@/lib/db";
import { PageHead, Card, Table } from "@/components/ui";
import { Form } from "@/components/client";
import { SettingsTabs, requireSetting } from "../tabs";
export const metadata = { title: "Departments" };
export default async function Page() {
  const ctx = await need(); requireSetting(ctx, "settings.manage");
  const depts = await q(`select d.*, u.name head_name, p.name parent_name, (select count(*)::int from employees e where e.department_id=d.id and e.employment_status<>'exited') people
                         from departments d left join users u on u.id=d.head_user_id left join departments p on p.id=d.parent_id where d.company_id=$1 order by d.name`, [ctx.company.id]);
  const users = await usersOptions(ctx);
  const deptOpts = depts.map((d) => ({ value: d.id, label: d.name }));
  return <div className="content">
    <PageHead title="Departments" meta="The department head approves purchase requests and documents for their department by default. Reporting lines are set on each employee." />
    <SettingsTabs ctx={ctx} current="/settings/departments" />
    <div className="split">
      <div className="stack">{depts.map((d) => <Card key={d.id} title={<>{d.name}{d.code ? <span className="subtle"> · {d.code}</span> : null}</>} actions={<a className="btn sm ghost" href={`/people?department=${d.id}`}>{d.people} people</a>}>
        <Form action="/api/settings/departments" extra={{ id: d.id }} initial={{ name: d.name, code: d.code, head_user_id: d.head_user_id, parent_id: d.parent_id }}
          fields={[[{ name: "name", label: "Name", required: true }, { name: "code", label: "Code" }], [{ name: "head_user_id", label: "Head", type: "select", options: users }, { name: "parent_id", label: "Part of", type: "select", options: deptOpts.filter((o) => o.value !== d.id) }]]} />
      </Card>)}</div>
      <Card title="Add department"><Form action="/api/settings/departments" resetOnSuccess submitLabel="Add department"
        fields={[{ name: "name", label: "Name", required: true }, { name: "code", label: "Code" }, { name: "head_user_id", label: "Head", type: "select", options: users }, { name: "parent_id", label: "Part of", type: "select", options: deptOpts }]} /></Card>
    </div>
  </div>;
}
