import { need, needModule } from "@/lib/page";
import { q } from "@/lib/db";
import { can } from "@/lib/ctx";
import { Forbidden, PageHead, Table, Card, Status } from "@/components/ui";
import { Form } from "@/components/client";
import { CrmTabs } from "../tabs";
import { date } from "@/lib/format";
export const metadata = { title: "Leads" };
export default async function Page() {
  const ctx = await need(); needModule(ctx, "crm");
  if (!can(ctx, "crm.read")) return <Forbidden what="CRM" />;
  const rows = await q(`select l.*, u.name owner_name, (l.follow_up_on < current_date) overdue from leads l left join users u on u.id=l.owner_id where l.company_id=$1 order by l.follow_up_on nulls last`, [ctx.company.id]);
  return <div className="content">
    <PageHead title="Leads" />
    <CrmTabs current="/crm/leads" />
    <div className="split"><Table head={["Lead", "Organisation", "Source", "Status", "Follow up", "Owner"]}>{rows.map((l) => <tr key={l.id}><td>{l.name}<div className="subtle">{l.email}</div></td><td>{l.organisation}</td><td>{l.source}</td><td><Status s={l.status} /></td><td>{date(l.follow_up_on)}{l.overdue && <> <Status s="overdue" /></>}</td><td>{l.owner_name}</td></tr>)}</Table>
      {can(ctx, "crm.write") && <Card title="Add lead"><Form action="/api/crm/leads" submitLabel="Add lead" resetOnSuccess fields={[{ name: "name", label: "Name", required: true }, { name: "organisation", label: "Organisation" }, { name: "email", label: "Email", type: "email" }, { name: "source", label: "Source" }, { name: "follow_up_on", label: "Follow up on", type: "date" }]} /></Card>}</div>
  </div>;
}
