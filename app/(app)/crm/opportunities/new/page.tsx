import { need, needModule, usersOptions } from "@/lib/page";
import { q } from "@/lib/db";
import { can } from "@/lib/ctx";
import { Forbidden, PageHead } from "@/components/ui";
import { Form } from "@/components/client";
export const metadata = { title: "New opportunity" };
export default async function Page() {
  const ctx = await need(); needModule(ctx, "crm");
  if (!can(ctx, "crm.write")) return <Forbidden what="creating opportunities" />;
  const cos = await q(`select id, name from crm_companies where company_id=$1 order by name`, [ctx.company.id]);
  const cts = await q(`select ct.id, ct.name, c.name co from crm_contacts ct left join crm_companies c on c.id=ct.crm_company_id where ct.company_id=$1 order by ct.name`, [ctx.company.id]);
  return <div className="content" style={{ maxWidth: 760 }}>
    <PageHead title="New opportunity" crumbs={[{ href: "/crm", label: "Customers" }]} />
    <div className="card"><Form action="/api/crm/opportunities" redirect="/crm/opportunities/{id}" submitLabel="Create" initial={{ owner_id: ctx.user.id, probability: 20 }}
      fields={[{ name: "name", label: "Deal name", required: true }, [{ name: "crm_company_id", label: "Company", type: "select", options: cos.map((c) => ({ value: c.id, label: c.name })) }, { name: "contact_id", label: "Contact", type: "select", options: cts.map((c) => ({ value: c.id, label: `${c.name}${c.co ? ` (${c.co})` : ""}` })) }],
        [{ name: "amount", label: "Amount (₹)", type: "number", required: true }, { name: "probability", label: "Probability %", type: "number" }, { name: "expected_close", label: "Expected close", type: "date" }, { name: "follow_up_on", label: "Follow up on", type: "date" }],
        { name: "owner_id", label: "Owner", type: "select", options: await usersOptions(ctx) }]} /></div>
  </div>;
}
