// Hire to employee without re-entry, then give that same record a sign-in.
import { test } from "node:test";
import assert from "node:assert/strict";
import { User, val } from "./helpers";

test("E. Hire to employee and invite", async (t) => {
  const [divya, admin, karthik] = await Promise.all(["divya", "admin", "karthik"].map((n) => User.login(`${n}@aerionix.demo`)));
  const cand = await val(`select id, name, email from candidates where name='Aditya Shenoy'`);
  let empId = "";
  await t.test("HR hires the candidate; the employee record carries the candidate's details", async () => {
    assert.equal((await karthik.post(`/api/candidates/${cand.id}/hire`, {})).status, 403, "employees can't hire");
    const r = await divya.post(`/api/candidates/${cand.id}/hire`, {});
    assert.equal(r.status, 200, r.text);
    const e = await val(`select id, name, personal_email, candidate_id, user_id from employees where candidate_id=$1`, [cand.id]);
    assert.equal(e.name, cand.name); assert.equal(e.personal_email, cand.email); assert.equal(e.user_id, null);
    const cl = await val(`select count(*)::int n from checklists where employee_id=$1 and kind='onboarding'`, [e.id]);
    assert.equal(cl.n, 1, "onboarding checklist created");
    empId = e.id;
  });
  await t.test("an admin invites that same employee; no duplicate record is created", async () => {
    const before = await val(`select count(*)::int n from employees`);
    assert.equal((await divya.post(`/api/settings/users`, { name: cand.name, email: "aditya@aerionix.demo", employee_id: empId })).status, 403, "HR without users.manage can't invite");
    const r = await admin.post(`/api/settings/users`, { name: cand.name, email: "aditya@aerionix.demo", employee_id: empId, roles: [] });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.employee_id, empId);
    assert.match(r.json.invite_link, /\/invite\//);
    const after = await val(`select count(*)::int n from employees`);
    assert.equal(after.n, before.n, "no second employee");
    const again = await admin.post(`/api/settings/users`, { name: cand.name, email: "aditya2@aerionix.demo", employee_id: empId, roles: [] });
    assert.equal(again.status, 409, "can't attach a second sign-in");
  });
});
