// Workflow D: access control across direct URLs, API, search, downloads and exports, per role and per company.
import { test } from "node:test";
import assert from "node:assert/strict";
import { User, val } from "./helpers";

const A = (n: string) => `${n}@aerionix.demo`;

test("D: access control", async (t) => {
  const [admin, priya, karthik, rohan, divya, ananya, nwAdmin] = await Promise.all([A("admin"), A("priya"), A("karthik"), A("rohan"), A("divya"), A("ananya"), "admin@northwind.demo"].map((e) => User.login(e)));
  const ids = await val(`select
      (select d.id from documents d where d.title like 'Offer letter and compensation (Priya Nair)') hr_doc,
      (select e.id from employees e join users u on u.id=e.user_id where u.email='priya@aerionix.demo') priya_emp,
      (select e.id from employees e join users u on u.id=e.user_id where u.email='imran@aerionix.demo') imran_emp,
      (select annual_ctc::text from employees e join users u on u.id=e.user_id where u.email='priya@aerionix.demo') priya_ctc,
      (select id from projects where code='PRJ-ESC2') esc, (select id from projects where code='PRJ-OPS1') ops,
      (select id from projects where code='NW-SECRET') nw, (select id from vendors where name like 'Udupi%') vendor_a,
      (select d.id from documents d where d.title='ESC casing drawing rev C') esc_doc`);

  await t.test("an employee cannot open another employee's private HR file by URL, API, search or download", async () => {
    assert.equal((await karthik.page(`/documents/${ids.hr_doc}`)).status, 404, "direct URL");
    const dl = await karthik.get(`/api/documents/${ids.hr_doc}/download`);
    assert.equal(dl.status, 404, "download API");
    assert.ok(!dl.text.includes("CONFIDENTIAL"));
    assert.equal((await karthik.get(`/api/documents/${ids.hr_doc}/download?inline=1`)).status, 404, "preview");
    const s = await karthik.get(`/api/search?q=Offer%20letter`);
    assert.equal(s.status, 200);
    assert.ok(!JSON.stringify(s.json).includes(ids.hr_doc), "search must not reveal the document");
    const profile = await karthik.page(`/people/${ids.priya_emp}?tab=documents`);
    assert.ok(!profile.text.includes("Offer letter and compensation"), "profile tab must not list it");
    const docs = await karthik.page(`/documents`);
    assert.ok(!docs.text.includes("Offer letter and compensation"), "documents list");
    // Sensitive employee fields stay hidden in API and export
    const emp = await karthik.get(`/api/employees/${ids.priya_emp}`);
    assert.ok(emp.status === 200 || emp.status === 404);
    if (emp.status === 200) { assert.equal(emp.json.employee?.annual_ctc ?? emp.json.annual_ctc, undefined, "salary hidden"); assert.ok(!emp.text.includes(String(ids.priya_ctc))); }
    const exp = await karthik.get(`/api/export/employees`);
    assert.ok(!exp.text.includes("Priya Nair"), "export has only rows in the employee's scope");
    const rows = exp.text.trim().split("\n").slice(1);
    assert.ok(rows.length === 1 && rows[0].includes("karthik@aerionix.demo"), "salary columns appear only for the employee's own row");
    assert.equal((await karthik.patch(`/api/employees/${ids.priya_emp}`, { title: "Hacked" })).status, 403);
    assert.equal((await karthik.get(`/api/export/audit`)).status, 403, "audit export");
  });

  await t.test("the employee and authorised HR can open it, and every download is audited", async () => {
    const own = await priya.get(`/api/documents/${ids.hr_doc}/download`);
    assert.equal(own.status, 200); assert.ok(own.text.includes("CONFIDENTIAL"));
    const hr = await divya.get(`/api/documents/${ids.hr_doc}/download`);
    assert.equal(hr.status, 200);
    assert.ok((await divya.get(`/api/search?q=Offer%20letter`)).text.includes(ids.hr_doc));
    const n = await val(`select count(*)::int n from audit_log where entity_type='document' and entity_id=$1 and action='download'`, [ids.hr_doc]);
    assert.ok(n.n >= 2);
    // A department manager of the same department without HR rights can't open it either
    assert.equal((await rohan.get(`/api/documents/${ids.hr_doc}/download`)).status, 404);
  });

  await t.test("a department manager sees only authorised records", async () => {
    // Rohan heads Engineering: sees Priya's project, not the Operations project, not company invoices
    assert.equal((await rohan.page(`/projects/${ids.esc}`)).status, 200);
    assert.equal((await rohan.page(`/projects/${ids.ops}`)).status, 404, "other department's project URL");
    assert.equal((await rohan.get(`/api/projects/${ids.ops}`)).status, 404, "other department's project API");
    const ps = await rohan.get(`/api/search?q=PRJ-OPS1`);
    assert.ok(!ps.text.includes(ids.ops), "search");
    const pe = await rohan.get(`/api/export/projects`);
    assert.ok(pe.text.includes("PRJ-ESC2") && !pe.text.includes("PRJ-OPS1"), "export rows scoped");
    assert.equal((await rohan.get(`/api/export/invoices`)).status, 403, "invoice export");
    const inv = await rohan.page(`/finance/invoices`);
    assert.ok(!inv.text.includes("INV-2026-0001"), "invoice list");
    // Team records: Priya (his report) shows; Imran (Operations) is outside his scope for leave and attendance
    const att = await rohan.page(`/people/attendance`);
    assert.ok(att.text.includes("Priya Nair"));
    assert.ok(!att.text.includes("Imran"), "attendance of another department");
    const leave = await rohan.page(`/people/leave`);
    assert.equal(leave.status, 200);
    const imr = await rohan.get(`/api/employees/${ids.imran_emp}`);
    if (imr.status === 200) assert.equal(imr.json.employee?.personal_phone ?? imr.json.personal_phone, undefined, "personal details hidden");
    // Finance can see invoices company-wide
    assert.equal((await ananya.get(`/api/export/invoices`)).status, 200);
  });

  await t.test("a user in one company cannot retrieve another company's records", async () => {
    for (const p of [`/projects/${ids.esc}`, `/documents/${ids.esc_doc}`, `/purchasing/vendors/${ids.vendor_a}`, `/people/${ids.priya_emp}`])
      assert.equal((await nwAdmin.page(p)).status, 404, `Northwind URL ${p}`);
    assert.equal((await nwAdmin.get(`/api/projects/${ids.esc}`)).status, 404);
    assert.equal((await nwAdmin.get(`/api/documents/${ids.esc_doc}/download`)).status, 404);
    assert.equal((await nwAdmin.get(`/api/employees/${ids.priya_emp}`)).status, 404);
    const s = await nwAdmin.get(`/api/search?q=ESC`);
    assert.ok(!s.text.includes("PRJ-ESC2"), "search");
    assert.ok(!(await nwAdmin.get(`/api/export/projects`)).text.includes("PRJ-ESC2"), "export");
    // Writing with a foreign id is refused
    const w = await nwAdmin.post(`/api/tasks`, { title: "Probe", project_id: ids.esc });
    assert.ok([403, 404, 422].includes(w.status), `cross-company write got ${w.status}`);
    const w2 = await nwAdmin.patch(`/api/purchasing/vendors/${ids.vendor_a}`, { name: "Taken over" });
    assert.ok([403, 404].includes(w2.status));
    // and the other direction
    assert.equal((await admin.page(`/projects/${ids.nw}`)).status, 404);
    assert.ok(!(await admin.get(`/api/search?q=SECRET`)).text.includes(ids.nw));
  });

  await t.test("disabling a module removes its entry points and blocks its API; re-enabling restores data", async () => {
    const off = await admin.post(`/api/settings/modules`, { module: "crm", enabled: false });
    assert.equal(off.status, 200);
    try {
      const home = await admin.page(`/`);
      assert.ok(!/href="\/crm"/.test(home.text), "sidebar link gone");
      assert.equal((await admin.page(`/crm`)).status, 404, "page");
      assert.equal((await admin.post(`/api/crm/leads`, { name: "Blocked lead" })).status, 403, "API (leads)");
      assert.equal((await admin.post(`/api/crm/companies`, { name: "Blocked Co" })).status, 403, "API write");
      assert.ok(!(await admin.get(`/api/search?q=SkyHaul`)).text.includes('"/crm/'), "search returns no CRM records");
      assert.ok(!(await admin.page(`/more`)).text.includes('href="/crm"'), "mobile More menu");
    } finally {
      assert.equal((await admin.post(`/api/settings/modules`, { module: "crm", enabled: true })).status, 200);
    }
    assert.equal((await admin.page(`/crm`)).status, 200);
    assert.ok((await admin.get(`/api/search?q=SkyHaul`)).text.includes('"/crm/'), "CRM records intact after re-enable");
    // Dependencies are explained and enforced
    const ppl = await admin.post(`/api/settings/modules`, { module: "people", enabled: false });
    assert.deepEqual(ppl.json.alsoUnavailable.sort(), ["Attendance", "HR"]);
    assert.equal((await priya.post(`/api/leave`, {})).status, 403, "HR API blocked while People is off");
    await admin.post(`/api/settings/modules`, { module: "hr", enabled: false });
    const bad = await admin.post(`/api/settings/modules`, { module: "hr", enabled: true });
    assert.equal(bad.status, 409, "can't enable HR before People");
    await admin.post(`/api/settings/modules`, { module: "people", enabled: true });
    assert.equal((await admin.post(`/api/settings/modules`, { module: "hr", enabled: true })).status, 200);
    // non-admins can't toggle modules
    assert.equal((await rohan.post(`/api/settings/modules`, { module: "crm", enabled: false })).status, 403);
  });
});
