/**
 * Demo data (fictional). Creates two clearly-labelled demo companies:
 *  - "Aerionix (Demo)"  — the main demo workspace
 *  - "Northwind Robotics (Demo)" — a second tenant used to prove cross-company isolation
 * Usage: npm run seed            (idempotent: skips if demo companies exist)
 *        npm run seed -- --reset (deletes ONLY demo companies, then recreates them)
 */
import { Client } from "pg";
import { createCompany, ensureFolder } from "../lib/company";
import { hashPassword } from "../lib/crypto";
import { putObject } from "../lib/storage";
import { createHash } from "node:crypto";

export const DEMO_PASSWORD = "demo-pass-2026";

export async function seed(url = process.env.DATABASE_URL!, reset = false) {
  const c = new Client({ connectionString: url });
  await c.connect();
  const q = async (sql: string, p: unknown[] = []) => (await c.query(sql, p as any[])).rows;
  const one = async (sql: string, p: unknown[] = []) => (await q(sql, p))[0];
  if (reset) {
    // Delete demo tenants only; live companies are never touched. FK triggers are paused inside one transaction.
    const ids = (await q(`select id from companies where is_demo`)).map((r) => r.id);
    if (ids.length) {
      await c.query("begin");
      await c.query("set local session_replication_role = replica");
      const tables = (await q(`select table_name from information_schema.columns where column_name='company_id' and table_schema='public' and table_name<>'companies'`)).map((r) => r.table_name);
      for (const t of tables) await q(`delete from ${t} where company_id = any($1::uuid[])`, [ids]);
      const children: [string, string, string][] = [
        ["approval_policy_steps", "policy_id", "approval_policies"], ["approval_steps", "request_id", "approval_requests"], ["approval_events", "request_id", "approval_requests"],
        ["pins", "user_id", "users"], ["checklist_items", "checklist_id", "checklists"], ["task_comments", "task_id", "tasks"], ["project_members", "project_id", "projects"],
        ["document_versions", "document_id", "documents"], ["document_shares", "document_id", "documents"], ["goods_receipt_lines", "receipt_id", "goods_receipts"],
        ["po_lines", "po_id", "purchase_orders"], ["purchase_request_lines", "pr_id", "purchase_requests"], ["vendor_bill_lines", "bill_id", "vendor_bills"],
        ["vendor_parts", "vendor_id", "vendors"], ["attendance_breaks", "session_id", "attendance_sessions"],
      ];
      for (const [t, col, parent] of children) await q(`delete from ${t} x where not exists (select 1 from ${parent} p where p.id = x.${col})`);
      await q(`delete from companies where id = any($1::uuid[])`, [ids]);
      await c.query("commit");
    }
  }
  if (await one(`select 1 from companies where is_demo limit 1`)) { console.log("Demo data already present"); await c.end(); return; }

  await c.query("begin");
  const pw = await hashPassword(DEMO_PASSWORD);
  const { company, adminId, roleIds } = await createCompany(c as any, {
    brandName: "Aerionix", legalName: "Redinium Technologies Private Limited", slug: "aerionix-demo", isDemo: true,
    legalAddress: "Plot 12, Industrial Area, Manipal, Udupi District, Karnataka 576104", gstin: "29AAACR0000X1Z5 (demo)",
    admin: { name: "Aarav Shetty", email: "admin@aerionix.demo", password: DEMO_PASSWORD },
  });
  const co = company.id;
  await q(`update companies set setup_completed_at=now(), setup_step=7, attendance_location_mode='optional' where id=$1`, [co]);

  const dept: Record<string, string> = {};
  for (const n of ["Leadership", "Engineering", "Operations", "Finance", "Sales", "People"]) dept[n] = (await one(`insert into departments(company_id, name, is_demo) values ($1,$2,true) returning id`, [co, n])).id;

  const people: Record<string, { user: string; emp: string }> = {};
  const adminEmp = (await one(`select id from employees where user_id=$1`, [adminId])).id;
  people.aarav = { user: adminId, emp: adminEmp };
  async function person(key: string, name: string, email: string, title: string, d: string, roles: [string, string, string | null][], manager?: string, extra: Record<string, any> = {}) {
    const u = await one(`insert into users(company_id, email, name, password_hash, status, is_demo) values ($1,$2,$3,$4,'active',true) returning id`, [co, email, name, pw]);
    const seq = await one(`update sequences set value=value+1 where company_id=$1 and name='employee' returning value`, [co]);
    const e = await one(`insert into employees(company_id, user_id, employee_code, name, work_email, title, department_id, manager_id, start_date, location, skills, phone, personal_email, date_of_birth, pan, bank_account, ifsc, annual_ctc, is_demo, shift_id)
                         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'Manipal',$10,$11,$12,$13,$14,$15,$16,$17,true,(select id from shifts where company_id=$1 and name='General')) returning id`,
      [co, u.id, `E${String(seq.value).padStart(4, "0")}`, name, email, title, dept[d], manager ? people[manager].emp : null, extra.start ?? "2024-06-03", extra.skills ?? [], extra.phone ?? "+91 90000 00000",
        `${key}.personal@example.com`, extra.dob ?? "1995-04-12", "ABCDE1234F (demo)", "XXXX-XXXX-1234 (demo)", "HDFC0000000", extra.ctc ?? 1200000]);
    for (const [rk, scope, sid] of roles) await q(`insert into user_roles(company_id, user_id, role_id, scope_type, scope_id) values ($1,$2,$3,$4,$5)`, [co, u.id, roleIds[rk], scope, sid]);
    people[key] = { user: u.id, emp: e.id };
  }
  const E: [string, string, null] = ["employee", "self", null];
  await person("meera", "Meera Rao", "meera@aerionix.demo", "Chief Executive Officer", "Leadership", [["management", "company", null], E], undefined, { ctc: 4800000, skills: ["Strategy", "Fundraising"] });
  await q(`update employees set manager_id=$1, department_id=$2 where id=$3`, [people.meera.emp, dept.Leadership, adminEmp]);
  await person("rohan", "Rohan Pai", "rohan@aerionix.demo", "Head of Engineering", "Engineering", [["dept_manager", "department", dept.Engineering], E], "meera", { ctc: 3200000, skills: ["Power electronics", "Motor control"] });
  await person("priya", "Priya Nair", "priya@aerionix.demo", "Hardware Engineer", "Engineering", [E], "rohan", { skills: ["PCB design", "Thermal", "SolidWorks"], dob: "1997-08-21" });
  await person("karthik", "Karthik Bhat", "karthik@aerionix.demo", "Firmware Engineer", "Engineering", [E], "rohan", { skills: ["Embedded C", "FOC", "STM32"] });
  await person("nikhil", "Nikhil Kulkarni", "nikhil@aerionix.demo", "Operations Manager", "Operations", [["dept_manager", "department", dept.Operations], E], "meera", { ctc: 2400000 });
  await person("sneha", "Sneha Hegde", "sneha@aerionix.demo", "Procurement Lead", "Operations", [["procurement", "company", null], E], "nikhil", { skills: ["Sourcing", "Vendor development"] });
  await person("imran", "Imran Sheikh", "imran@aerionix.demo", "Stores Executive", "Operations", [["stores", "company", null], E], "nikhil");
  await person("ananya", "Ananya Joshi", "ananya@aerionix.demo", "Finance Manager", "Finance", [["finance", "company", null], E], "meera", { ctc: 2200000 });
  await person("vikram", "Vikram Menon", "vikram@aerionix.demo", "Sales Lead", "Sales", [["sales", "company", null], E], "meera");
  await person("divya", "Divya Kamath", "divya@aerionix.demo", "HR Manager", "People", [["hr_manager", "company", null], E], "meera");
  for (const [d, k] of [["Leadership", "meera"], ["Engineering", "rohan"], ["Operations", "nikhil"], ["Finance", "ananya"], ["Sales", "vikram"], ["People", "divya"]]) await q(`update departments set head_user_id=$1 where id=$2`, [people[k].user, dept[d]]);

  // leave balances
  const lts = await q(`select id, annual_quota from leave_types where company_id=$1`, [co]);
  for (const p of Object.values(people)) for (const t of lts) for (const y of [2026, 2027]) await q(`insert into leave_balances(company_id, employee_id, leave_type_id, year, entitled) values ($1,$2,$3,$4,$5)`, [co, p.emp, t.id, y, t.annual_quota]);
  for (const [d, n] of [["2026-12-25", "Christmas"], ["2027-01-01", "New Year (optional)"], ["2027-01-15", "Makara Sankranti"], ["2027-01-26", "Republic Day"], ["2027-03-08", "Maha Shivaratri"], ["2027-04-14", "Dr. Ambedkar Jayanti"]])
    await q(`insert into holidays(company_id, date, name, optional) values ($1,$2,$3,$4)`, [co, d, n, n.includes("optional")]);

  // Projects
  const proj = async (code: string, name: string, owner: string, d: string, budget: number, start: string, due: string, members: string[], health = "on_track", status = "active", desc = "") => {
    const p = await one(`insert into projects(company_id, code, name, description, owner_id, department_id, budget, start_date, due_date, health, status, is_demo) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,true) returning id`,
      [co, code, name, desc, people[owner].user, dept[d], budget, start, due, health, status]);
    for (const m of new Set([owner, ...members])) await q(`insert into project_members(project_id, user_id, role) values ($1,$2,$3)`, [p.id, people[m].user, m === owner ? "owner" : "member"]);
    await ensureFolder(c as any, co, "project", p.id, `${code} ${name}`);
    return p.id as string;
  };
  const esc = await proj("PRJ-ESC2", "ESC Gen-2 Controller", "rohan", "Engineering", 4500000, "2026-10-01", "2027-03-31", ["priya", "karthik", "sneha"], "on_track", "active", "Second-generation 80A electronic speed controller with machined aluminium casing.");
  const rig = await proj("PRJ-RIG", "Motor Test Rig", "priya", "Engineering", 600000, "2026-11-01", "2027-01-31", ["karthik"], "at_risk");
  const erp = await proj("PRJ-OPS1", "Stores Layout Revamp", "nikhil", "Operations", 250000, "2026-09-15", "2026-12-10", ["imran"], "off_track", "blocked");
  await q(`insert into sequences(company_id,name,value) values ($1,'employee',11) on conflict (company_id,name) do update set value=11`, [co]);

  const ms = async (p: string, name: string, due: string, owner: string, status = "open") => (await one(`insert into milestones(company_id, project_id, name, due_date, owner_id, status) values ($1,$2,$3,$4,$5,$6) returning id`, [co, p, name, due, people[owner].user, status])).id;
  const m1 = await ms(esc, "Design freeze", "2026-12-20", "rohan");
  await ms(esc, "EVT build (50 units)", "2027-02-01", "priya");
  await ms(esc, "Casing production start", "2027-02-15", "sneha");
  await ms(rig, "Rig commissioning", "2027-01-20", "priya");
  const t = async (p: string | null, title: string, who: string, by: string, status: string, priority: string, due: string | null, extra: Record<string, any> = {}) =>
    (await one(`insert into tasks(company_id, project_id, milestone_id, title, status, priority, assignee_id, creator_id, due_date, blocker, recurrence, position, is_demo) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11, extract(epoch from now()), true) returning id`,
      [co, p, extra.ms ?? null, title, status, priority, people[who].user, people[by].user, due, extra.blocker ?? null, extra.recurrence ?? null])).id;
  const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  const addDays = (n: number) => new Date(Date.now() + 5.5 * 3600e3 + n * 86400e3).toISOString().slice(0, 10);
  await t(esc, "Finalise casing drawing rev C (6063-T6, anodised)", "priya", "rohan", "in_progress", "high", today, { ms: m1 });
  await t(esc, "Thermal simulation at 80A continuous", "priya", "rohan", "todo", "high", addDays(3), { ms: m1 });
  await t(esc, "Gate driver dead-time tuning", "karthik", "rohan", "blocked", "urgent", addDays(-2), { blocker: "Waiting for rev B boards from assembler" });
  await t(esc, "Firmware: regenerative braking", "karthik", "rohan", "todo", "medium", addDays(10));
  await t(rig, "Order load cell and DAQ", "priya", "priya", "done", "medium", addDays(-5));
  await t(rig, "Commission dyno and log baseline", "priya", "priya", "in_progress", "high", addDays(-1));
  await t(erp, "Label bins for fasteners", "imran", "nikhil", "blocked", "low", addDays(-6), { blocker: "Label printer not delivered" });
  await t(null, "Weekly purchase status update", "sneha", "sneha", "todo", "medium", today, { recurrence: "weekly" });
  await t(null, "Submit November expense claims", "priya", "priya", "todo", "low", addDays(2));
  await t(null, "Review Q4 hiring plan", "meera", "meera", "todo", "high", addDays(1));
  await t(null, "Prepare monthly MIS", "ananya", "ananya", "todo", "high", addDays(4), { recurrence: "monthly" });

  // Vendors & parts
  const vendor = async (name: string, city: string, state: string, caps: string[], cap: number, terms: string, extra: Record<string, any> = {}) =>
    (await one(`insert into vendors(company_id, name, city, state, capabilities, monthly_capacity, payment_terms, contact_name, email, phone, gstin, is_demo) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,true) returning id`,
      [co, name, city, state, caps, cap, terms, extra.contact ?? "Sales desk", extra.email ?? `sales@${name.toLowerCase().replace(/[^a-z]+/g, "")}.example`, "+91 80000 00000", "29XXXXX0000X1Z0 (demo)"])).id;
  const v1 = await vendor("Udupi Precision Machining", "Udupi", "Karnataka", ["CNC machining", "6063/6061 aluminium", "Anodising"], 6000, "30 days from invoice");
  const v2 = await vendor("Peenya Alu Extrusions", "Bengaluru", "Karnataka", ["Aluminium extrusion", "CNC finishing", "Powder coating"], 10000, "45 days from invoice");
  const v3 = await vendor("Coimbatore CNC Works", "Coimbatore", "Tamil Nadu", ["CNC machining", "VMC", "Hard anodising"], 4000, "50% advance, 50% on delivery");
  await vendor("Mangaluru Fasteners", "Mangaluru", "Karnataka", ["Fasteners", "Stainless hardware"], 200000, "30 days");
  await vendor("Hubballi PCB Assembly", "Hubballi", "Karnataka", ["PCB assembly", "SMT", "Conformal coating"], 15000, "30 days");
  const part = async (sku: string, name: string, cat: string, mat: string | null, uom: string, reorder: number, onHand: number, cost: number) =>
    (await one(`insert into parts(company_id, sku, name, category, material, uom, reorder_level, on_hand, avg_cost, is_demo) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,true) returning id`, [co, sku, name, cat, mat, uom, reorder, onHand, cost])).id;
  const casing = await part("ESC-CASE-6063", "ESC casing, aluminium 6063-T6, anodised", "Mechanical", "Aluminium 6063-T6", "pcs", 2000, 0, 0);
  const screws = await part("FST-M3-8-SS", "Screw M3x8 stainless, Torx", "Fasteners", "SS304", "pcs", 5000, 3200, 2.1);
  await part("THM-PAD-1MM", "Thermal pad 1 mm, 6 W/mK", "Thermal", null, "pcs", 1000, 4200, 14.5);
  await part("PCB-ESC2-B", "ESC Gen-2 power board rev B (assembled)", "Electronics", null, "pcs", 50, 12, 2850);
  for (const [v, p, moq, lt] of [[v1, casing, 1000, 21], [v2, casing, 5000, 35], [v3, casing, 2000, 28]] as const) await q(`insert into vendor_parts(vendor_id, part_id, moq, lead_time_days) values ($1,$2,$3,$4)`, [v, p, moq, lt]);
  // stock history for screws (issued to rig from general stock)
  await q(`insert into stock_movements(company_id, part_id, qty, kind, unit_cost, idempotency_key, created_by, note) values ($1,$2,5000,'adjustment',2.1,'seed-open-screws',$3,'Opening stock')`, [co, screws, people.imran.user]);
  await q(`insert into stock_movements(company_id, part_id, qty, kind, unit_cost, project_id, charge_to_project, idempotency_key, created_by, note) values ($1,$2,-1800,'issue',2.1,$3,true,'seed-issue-screws',$4,'For rig fixtures')`, [co, screws, rig, people.imran.user]);

  // CRM
  const cc = async (name: string, ind: string, city: string, owner: string) => (await one(`insert into crm_companies(company_id, name, industry, city, owner_id, is_demo) values ($1,$2,$3,$4,$5,true) returning id`, [co, name, ind, city, people[owner].user])).id;
  const sky = await cc("SkyHaul Logistics", "Drone delivery", "Pune", "vikram");
  const agri = await cc("Krishi Drones", "Agri-spraying drones", "Hyderabad", "vikram");
  const aero = await cc("Garuda Aero Labs", "Research UAVs", "Bengaluru", "vikram");
  const ct = async (cid: string, name: string, title: string, email: string) => (await one(`insert into crm_contacts(company_id, crm_company_id, name, title, email, phone, owner_id, is_demo) values ($1,$2,$3,$4,$5,'+91 98000 00000',$6,true) returning id`, [co, cid, name, title, email, people.vikram.user])).id;
  const skyC = await ct(sky, "Ritu Deshpande", "Head of Hardware", "ritu@skyhaul.example");
  const agriC = await ct(agri, "Suresh Reddy", "CTO", "suresh@krishidrones.example");
  await ct(aero, "Dr. Lakshmi Iyer", "Principal Scientist", "lakshmi@garuda.example");
  const opp = async (name: string, cid: string, contact: string, stage: string, amount: number, prob: number, close: string, follow: string | null) =>
    (await one(`insert into opportunities(company_id, name, crm_company_id, contact_id, stage, amount, probability, expected_close, owner_id, follow_up_on, is_demo, won_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,true, case when $5='won' then now() end) returning id`, [co, name, cid, contact, stage, amount, prob, close, people.vikram.user, follow])).id;
  const o1 = await opp("Delivery drone ESC supply, 2,000 units", sky, skyC, "negotiation", 5600000, 70, "2026-12-31", addDays(1));
  await opp("Agri-sprayer propulsion kit pilot", agri, agriC, "proposal", 1800000, 40, "2027-02-15", addDays(5));
  await opp("Custom ESC for research UAV", aero, null as any, "qualification", 450000, 20, "2027-03-01", addDays(-1));
  for (const [kind, s, d] of [["call", "Intro call; they need 2,000 ESCs for Q2 fleet expansion", 20], ["email", "Sent datasheet and pricing for 80A ESC", 12], ["meeting", "On-site demo in Pune; thermal performance well received", 5]] as const)
    await q(`insert into crm_activities(company_id, crm_company_id, contact_id, opportunity_id, kind, summary, occurred_at, author_id) values ($1,$2,$3,$4,$5,$6, now() - make_interval(days => $7::int), $8)`, [co, sky, skyC, o1, kind, s, d, people.vikram.user]);
  await q(`insert into leads(company_id, name, organisation, email, source, status, owner_id, follow_up_on, is_demo) values ($1,'Arjun Rao','Vayu Mapping','arjun@vayu.example','Trade show','contacted',$2,$3,true), ($1,'Neha Kulkarni','Pashu Drones','neha@pashu.example','Website','new',$2,$4,true)`, [co, people.vikram.user, addDays(2), addDays(7)]);
  // Older finance: invoice with partial payment on rig (internal demo) to show cash vs invoiced
  const inv = await one(`insert into invoices(company_id, number, crm_company_id, issue_date, due_date, description, subtotal, gst_rate, tax, total, amount_received, status, created_by, is_demo)
                         values ($1,'INV-2026-0001',$2,'2026-11-05','2026-12-05','Engineering samples: 20 x ESC Gen-1',380000,18,68400,448400,200000,'partially_paid',$3,true) returning id`, [co, aero, people.ananya.user]);
  await q(`insert into invoice_payments(company_id, invoice_id, amount, received_on, method, reference, idempotency_key, created_by) values ($1,$2,200000,'2026-11-20','NEFT','UTR-DEMO-001','seed-pay-1',$3)`, [co, inv.id, people.ananya.user]);
  await q(`insert into sequences(company_id,name,value) values ($1,'inv',1)`, [co]);
  await q(`insert into expenses(company_id, employee_id, project_id, category, description, amount, spent_on, status, reimbursed_on, is_demo) values ($1,$2,$3,'Travel','Bus to Bengaluru vendor visit',1850,'2026-11-18','reimbursed','2026-11-25',true)`, [co, people.priya.emp, esc]);

  // HR: recruitment, performance (confidential), private employee document
  const op = await one(`insert into job_openings(company_id, title, department_id, hiring_manager_id, status, is_demo) values ($1,'Power Electronics Engineer',$2,$3,'open',true) returning id`, [co, dept.Engineering, people.rohan.user]);
  await q(`insert into candidates(company_id, opening_id, name, email, phone, source, stage, expected_ctc, offered_title, offered_start_date, is_demo) values
           ($1,$2,'Aditya Shenoy','aditya.s@example.com','+91 99000 11111','Referral','offer',1400000,'Power Electronics Engineer','2027-01-04',true),
           ($1,$2,'Fatima Khan','fatima.k@example.com','+91 99000 22222','LinkedIn','interview',1300000,null,null,true),
           ($1,$2,'Rahul Prabhu','rahul.p@example.com',null,'Careers page','applied',null,null,null,true)`, [co, op.id]);
  await q(`insert into performance_reviews(company_id, employee_id, reviewer_id, period, goals, summary, outcome) values ($1,$2,$3,'H1 2026','Own ESC casing DFM; mentor intern','Delivered casing rev B on time; strong DFM inputs. (Fictional demo record.)','Meets expectations')`, [co, people.priya.emp, people.rohan.user]);
  const pf = await ensureFolder(c as any, co, "employee", people.priya.emp, "Priya Nair (HR file)");
  const content = Buffer.from("CONFIDENTIAL (demo): Priya Nair offer letter and compensation summary. Fictional record.\n");
  const key = await putObject(co, content);
  const d1 = await one(`insert into documents(company_id, folder_id, title, owner_id, status, current_version, is_demo) values ($1,$2,'Offer letter and compensation (Priya Nair)',$3,'approved',1,true) returning id`, [co, pf, people.divya.user]);
  await q(`insert into document_versions(document_id, version, storage_key, filename, mime, size_bytes, sha256, uploaded_by) values ($1,1,$2,'priya-offer-letter.txt','text/plain',$3,$4,$5)`, [d1.id, key, content.length, createHash("sha256").update(content).digest("hex"), people.divya.user]);
  const compFolder = (await one(`select id from folders where company_id=$1 and kind='company'`, [co])).id;
  const pol = Buffer.from("Aerionix travel and expense policy (demo). Economy travel; receipts above Rs 500.\n");
  const k2 = await putObject(co, pol);
  const d2 = await one(`insert into documents(company_id, folder_id, title, owner_id, status, current_version, is_demo) values ($1,$2,'Travel and expense policy',$3,'approved',1,true) returning id`, [co, compFolder, people.ananya.user]);
  await q(`insert into document_versions(document_id, version, storage_key, filename, mime, size_bytes, sha256, uploaded_by) values ($1,1,$2,'expense-policy.txt','text/plain',$3,$4,$5)`, [d2.id, k2, pol.length, createHash("sha256").update(pol).digest("hex"), people.ananya.user]);
  const escFolder = (await one(`select id from folders where project_id=$1`, [esc])).id;
  const drw = Buffer.from("ESC casing drawing rev C (demo placeholder).\n");
  const k3 = await putObject(co, drw);
  const d3 = await one(`insert into documents(company_id, folder_id, title, owner_id, status, current_version, is_demo) values ($1,$2,'ESC casing drawing rev C',$3,'draft',1,true) returning id`, [co, escFolder, people.priya.user]);
  await q(`insert into document_versions(document_id, version, storage_key, filename, mime, size_bytes, sha256, uploaded_by) values ($1,1,$2,'esc-casing-revC.txt','text/plain',$3,$4,$5)`, [d3.id, k3, drw.length, createHash("sha256").update(drw).digest("hex"), people.priya.user]);

  // A little attendance history (incl. overnight session for Imran)
  for (let i = 1; i <= 5; i++) for (const k of ["priya", "karthik", "rohan", "sneha"]) {
    const d = addDays(-i);
    await q(`insert into attendance_sessions(company_id, employee_id, work_date, check_in_at, check_out_at) values ($1,$2,$3, ($3::date + time '09:35') at time zone 'Asia/Kolkata', ($3::date + time '18:40') at time zone 'Asia/Kolkata')`, [co, people[k].emp, d]);
  }
  await q(`update employees set shift_id=(select id from shifts where company_id=$1 and name='Night (overnight)') where id=$2`, [co, people.imran.emp]);
  await q(`insert into attendance_sessions(company_id, employee_id, work_date, check_in_at, check_out_at) values ($1,$2,$3, ($3::date + time '22:02') at time zone 'Asia/Kolkata', ($3::date + 1 + time '06:05') at time zone 'Asia/Kolkata')`, [co, people.imran.emp, addDays(-2)]);

  // Second tenant
  const nw = await createCompany(c as any, { brandName: "Northwind Robotics", legalName: "Northwind Robotics LLP", slug: "northwind-demo", isDemo: true, admin: { name: "Olivia Fernandes", email: "admin@northwind.demo", password: DEMO_PASSWORD } });
  await q(`update companies set setup_completed_at=now() where id=$1`, [nw.company.id]);
  const nwp = await one(`insert into projects(company_id, code, name, owner_id, budget, is_demo) values ($1,'NW-SECRET','Northwind confidential gimbal',$2,999999,true) returning id`, [nw.company.id, nw.adminId]);
  await q(`insert into project_members(project_id, user_id, role) values ($1,$2,'owner')`, [nwp.id, nw.adminId]);
  await q(`insert into vendors(company_id, name, city, is_demo) values ($1,'Northwind Secret Supplier','Chennai',true)`, [nw.company.id]);
  await c.query("commit");
  await c.end();
  console.log("Seeded demo companies. Password for all demo users:", DEMO_PASSWORD);
  return { companyId: co, people, esc, casing, vendors: [v1, v2, v3], opp: o1, northwind: nw.company.id, northwindProject: nwp.id };
}

if (process.argv[1]?.endsWith("seed.ts")) {
  seed(process.env.DATABASE_URL, process.argv.includes("--reset")).catch((e) => { console.error(e); process.exit(1); });
}
