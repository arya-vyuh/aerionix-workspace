// Inflate the demo company with a larger, labelled dataset for dashboard performance measurement.
// Usage: npm run seed -- --reset && npx tsx --env-file=.env.local scripts/perf-data.ts
import { one, q, tx } from "../lib/db";
async function main() {
  const co = (await one(`select id from companies where slug='aerionix-demo'`)).id;
  await tx(async (c) => {
    const users = (await q(`select id from users where company_id=$1`, [co], c)).map((u) => u.id);
    const depts = (await q(`select id from departments where company_id=$1`, [co], c)).map((d) => d.id);
    await q(`insert into employees(company_id, employee_code, name, title, department_id, employment_status, start_date, is_demo)
             select $1, 'P'||lpad(g::text,4,'0'), 'Perf Employee '||g, 'Technician', ($2::uuid[])[1 + g % array_length($2::uuid[],1)], 'active', current_date - (g||' days')::interval, true from generate_series(1,200) g`, [co, depts], c);
    await q(`insert into projects(company_id, code, name, owner_id, department_id, status, health, start_date, due_date, budget, is_demo)
             select $1, 'PERF-'||lpad(g::text,3,'0'), 'Perf project '||g, ($2::uuid[])[1 + g % array_length($2::uuid[],1)], ($3::uuid[])[1 + g % array_length($3::uuid[],1)], 'active',
                    (array['on_track','at_risk','off_track'])[1 + g % 3], current_date - 60, current_date + g, 1000000 + g*10000, true from generate_series(1,60) g`, [co, users, depts], c);
    await q(`insert into project_members(project_id, user_id, role) select p.id, u, 'member' from projects p, unnest($2::uuid[]) u where p.company_id=$1 and p.code like 'PERF-%' on conflict do nothing`, [co, users], c);
    await q(`insert into tasks(company_id, project_id, title, status, priority, assignee_id, creator_id, due_date, is_demo)
             select $1, p.id, 'Perf task '||g, (array['todo','in_progress','blocked','done'])[1 + g % 4], (array['low','medium','high','urgent'])[1 + g % 4],
                    ($2::uuid[])[1 + g % array_length($2::uuid[],1)], ($2::uuid[])[1 + (g+1) % array_length($2::uuid[],1)], current_date + (g % 30) - 10, true
             from generate_series(1,6000) g join lateral (select id from projects where company_id=$1 and code like 'PERF-%' order by code offset (g % 60) limit 1) p on true`, [co, users], c);
    await q(`update tasks set blocker='Waiting on parts' where company_id=$1 and status='blocked' and blocker is null`, [co], c);
    const vendors = (await q(`select id from vendors where company_id=$1`, [co], c)).map((v) => v.id);
    await q(`insert into purchase_orders(company_id, number, vendor_id, project_id, legal_entity_name, status, issue_date, expected_date, subtotal, tax, total)
             select $1, 'PO-PERF-'||lpad(g::text,4,'0'), ($2::uuid[])[1 + g % array_length($2::uuid[],1)], (select id from projects where company_id=$1 and code='PERF-'||lpad((1 + g % 60)::text,3,'0')),
                    'Redinium Technologies Private Limited', (array['issued','partially_received','received'])[1 + g % 3], current_date - (g % 90), current_date + (g % 30), 100000, 18000, 118000
             from generate_series(1,800) g`, [co, vendors], c);
    await q(`insert into po_lines(po_id, description, qty_ordered, qty_received, unit_price)
             select id, 'Perf line', 1000, case status when 'issued' then 0 when 'partially_received' then 400 else 1000 end, 100 from purchase_orders where company_id=$1 and number like 'PO-PERF-%'`, [co], c);
    await q(`insert into notifications(company_id, user_id, kind, title, link, read_at) select $1, ($2::uuid[])[1 + g % array_length($2::uuid[],1)], 'info', 'Perf notification '||g, '/', case when g % 3 = 0 then null else now() end from generate_series(1,5000) g`, [co, users], c);
    await q(`insert into activity(company_id, project_id, entity_type, actor_id, summary) select $1, p.id, 'task', ($2::uuid[])[1], 'Perf activity '||g from generate_series(1,5000) g join lateral (select id from projects where company_id=$1 and code like 'PERF-%' order by code offset (g % 60) limit 1) p on true`, [co, users], c);
  });
  const n = await one(`select (select count(*) from employees where company_id=$1) employees, (select count(*) from projects where company_id=$1) projects, (select count(*) from tasks where company_id=$1) tasks,
    (select count(*) from purchase_orders where company_id=$1) pos, (select count(*) from notifications where company_id=$1) notifications, (select count(*) from activity where company_id=$1) activity`, [co]);
  console.log(JSON.stringify(n));
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
