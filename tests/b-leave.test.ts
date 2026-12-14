import { test } from "node:test";
import assert from "node:assert/strict";
import { User, val } from "./helpers";

function nextWeekday(offsetDays: number) {
  const d = new Date(Date.now() + 5.5 * 3600e3 + offsetDays * 864e5);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

test("B. Employee leave", async (t) => {
  const priya = await User.login("priya@aerionix.demo");
  const rohan = await User.login("rohan@aerionix.demo");
  const karthik = await User.login("karthik@aerionix.demo");
  const divya = await User.login("divya@aerionix.demo");
  const lt = await val(`select t.id from leave_types t join companies c on c.id=t.company_id where c.slug='aerionix-demo' and t.name='Casual leave'`);
  const emp = await val(`select e.id from employees e join users u on u.id=e.user_id where u.email='priya@aerionix.demo'`);
  const start = nextWeekday(21);
  const d2 = new Date(start + "T00:00:00Z"); d2.setUTCDate(d2.getUTCDate() + 1); if (d2.getUTCDay() === 0) d2.setUTCDate(d2.getUTCDate() + 1);
  const end = d2.toISOString().slice(0, 10);
  const year = Number(start.slice(0, 4));
  const before = await val(`select used from leave_balances where employee_id=$1 and leave_type_id=$2 and year=$3`, [emp.id, lt.id, year]);
  const REASON = "Sister's wedding in Kochi (private)";
  let leaveId = "", approvalId = "";

  await t.test("employee submits leave", async () => {
    const r = await priya.post("/api/leave", { leave_type_id: lt.id, start_date: start, end_date: end, reason: REASON });
    assert.equal(r.status, 200, r.text);
    leaveId = r.json.id;
    assert.equal(r.json.days, 2);
    approvalId = (await val(`select approval_request_id from leave_requests where id=$1`, [leaveId])).approval_request_id;
    const dup = await priya.post("/api/leave", { leave_type_id: lt.id, start_date: start, end_date: start });
    assert.equal(dup.status, 409, "overlapping request blocked");
  });

  await t.test("manager sees it in Approvals and approves it", async () => {
    const page = await rohan.page("/approvals");
    assert.ok(page.text.includes("Casual leave: Priya Nair"), "in Rohan's inbox");
    assert.equal((await karthik.post(`/api/approvals/${approvalId}`, { action: "approve" })).status, 403, "a peer can't approve");
    assert.equal((await priya.post(`/api/approvals/${approvalId}`, { action: "approve" })).status, 403, "no self-approval");
    const r = await rohan.post(`/api/approvals/${approvalId}`, { action: "approve" });
    assert.equal(r.json.status, "approved", r.text);
  });

  await t.test("employee is notified", async () => {
    const n = await priya.get("/api/notifications");
    assert.ok(n.json.notifications.some((x: any) => x.kind === "approval_decision" && x.title.startsWith("Approved: Casual leave")));
  });

  await t.test("balance updates exactly once", async () => {
    const after = await val(`select used from leave_balances where employee_id=$1 and leave_type_id=$2 and year=$3`, [emp.id, lt.id, year]);
    assert.equal(Number(after.used) - Number(before?.used ?? 0), 2);
    assert.equal((await rohan.post(`/api/approvals/${approvalId}`, { action: "approve" })).status, 409, "second approval rejected");
    const again = await val(`select used from leave_balances where employee_id=$1 and leave_type_id=$2 and year=$3`, [emp.id, lt.id, year]);
    assert.equal(Number(again.used), Number(after.used));
  });

  await t.test("team calendar shows the absence", async () => {
    const page = await karthik.page(`/people/leave?month=${start.slice(0, 7)}`);
    assert.equal(page.status, 200);
    assert.ok(page.text.includes("Priya Nair on leave"), "absence visible to a teammate");
    assert.ok(!page.text.includes("Kochi"), "reason not on calendar");
  });

  await t.test("another employee cannot see the private reason", async () => {
    const api = await karthik.get(`/api/leave/${leaveId}`);
    assert.equal(api.status, 200);
    assert.equal(api.json.reason, undefined);
    const page = await karthik.page(`/people/leave/${leaveId}`);
    assert.ok(!page.text.includes("Kochi"));
    assert.equal((await karthik.page(`/approvals/${approvalId}`)).status, 404);
    assert.equal((await karthik.get(`/api/approvals/${approvalId}`)).status, 404);
    const search = await karthik.get(`/api/search?q=Kochi`);
    assert.equal(search.json.results.length, 0);
    // owner, approver and HR can
    assert.equal((await priya.get(`/api/leave/${leaveId}`)).json.reason, REASON);
    assert.equal((await rohan.get(`/api/leave/${leaveId}`)).json.reason, REASON);
    assert.equal((await divya.get(`/api/leave/${leaveId}`)).json.reason, REASON);
  });
});
