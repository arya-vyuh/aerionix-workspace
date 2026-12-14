import { test } from "node:test";
import assert from "node:assert/strict";
import { User, val } from "./helpers";

test("C. Customer to project", async (t) => {
  const vikram = await User.login("vikram@aerionix.demo");   // sales
  const rohan = await User.login("rohan@aerionix.demo");     // department manager
  const karthik = await User.login("karthik@aerionix.demo"); // assignee
  const opp = await val(`select o.id, o.crm_company_id, o.contact_id from opportunities o where o.name like 'Delivery drone ESC supply%'`);
  const eng = await val(`select id from departments where name='Engineering' and company_id=(select id from companies where slug='aerionix-demo')`);
  const rohanId = (await val(`select id from users where email='rohan@aerionix.demo'`)).id;
  const karthikId = (await val(`select id from users where email='karthik@aerionix.demo'`)).id;
  let projectId = "", milestoneId = "", taskId = "";

  await t.test("a project can't be created before the deal is won", async () => {
    assert.equal((await vikram.post(`/api/crm/opportunities/${opp.id}/convert`, {})).status, 409);
  });

  await t.test("sales marks the opportunity won and creates a project from it", async () => {
    assert.equal((await rohan.patch(`/api/crm/opportunities/${opp.id}`, { stage: "won" })).status, 403, "non-sales can't change stages");
    const w = await vikram.patch(`/api/crm/opportunities/${opp.id}`, { stage: "won" });
    assert.equal(w.status, 200, w.text);
    const r = await vikram.post(`/api/crm/opportunities/${opp.id}/convert`, { name: "SkyHaul: Delivery drone ESC supply", owner_id: rohanId, department_id: eng.id, budget: 4000000, due_date: "2027-06-30" });
    assert.equal(r.status, 200, r.text);
    projectId = r.json.id;
    const again = await vikram.post(`/api/crm/opportunities/${opp.id}/convert`, {});
    assert.equal(again.json.id, projectId, "converting twice returns the same project");
  });

  await t.test("the project keeps the customer, contact and opportunity link", async () => {
    const p = await val(`select crm_company_id, contact_id, opportunity_id, owner_id from projects where id=$1`, [projectId]);
    assert.equal(p.crm_company_id, opp.crm_company_id);
    assert.equal(p.contact_id, opp.contact_id);
    assert.equal(p.opportunity_id, opp.id);
    assert.equal((await val(`select project_id from opportunities where id=$1`, [opp.id])).project_id, projectId);
    assert.ok(Number((await val(`select count(*) n from crm_activities where opportunity_id=$1`, [opp.id])).n) >= 4, "sales history preserved");
    const page = await rohan.page(`/projects/${projectId}`);
    assert.equal(page.status, 200);
    for (const s of ["SkyHaul Logistics", "Ritu Deshpande", "Delivery drone ESC supply"]) assert.ok(page.text.includes(s), `project page shows ${s}`);
  });

  await t.test("a manager assigns a milestone and a task", async () => {
    const m = await rohan.post(`/api/projects/${projectId}/milestones`, { name: "First article inspection", due_date: "2027-02-28", owner_id: karthikId });
    assert.equal(m.status, 200, m.text); milestoneId = m.json.id;
    const tk = await rohan.post(`/api/tasks`, { title: "Adapt firmware for SkyHaul telemetry bus", project_id: projectId, milestone_id: milestoneId, assignee_id: karthikId, priority: "high", due_date: "2027-01-20" });
    assert.equal(tk.status, 200, tk.text); taskId = tk.json.id;
  });

  await t.test("the task appears immediately in the assignee's My Work and on the project board", async () => {
    const mw = await karthik.page(`/my-work`);
    assert.ok(mw.text.includes("Adapt firmware for SkyHaul telemetry bus"), "in My Work");
    const board = await karthik.page(`/projects/${projectId}?tab=tasks`);
    assert.equal(board.status, 200, "assignee can open the project");
    assert.ok(board.text.includes("Adapt firmware for SkyHaul telemetry bus"), "on the project board");
    const n = await karthik.get(`/api/notifications`);
    assert.ok(n.json.notifications.some((x: any) => x.title === "New task: Adapt firmware for SkyHaul telemetry bus"));
    // the same record: an update from My Work shows on the board
    assert.equal((await karthik.patch(`/api/tasks/${taskId}`, { status: "in_progress" })).status, 200);
    assert.equal((await val(`select status from tasks where id=$1`, [taskId])).status, "in_progress");
    assert.equal((await karthik.patch(`/api/tasks/${taskId}`, { status: "blocked" })).status, 422, "blocked needs a reason");
  });
});
