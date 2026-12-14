import { test } from "node:test";
import assert from "node:assert/strict";
import { User, key, val } from "./helpers";

/**
 * Workflow A: purchase to delivery, through the same endpoints the UI uses.
 * 20,000 aluminium 6063-T6 ESC casings for project PRJ-ESC2.
 */
test("A. Purchase to delivery", async (t) => {
  const priya = await User.login("priya@aerionix.demo");      // engineer (requester)
  const sneha = await User.login("sneha@aerionix.demo");      // procurement
  const rohan = await User.login("rohan@aerionix.demo");      // head of engineering, project owner
  const meera = await User.login("meera@aerionix.demo");      // management
  const imran = await User.login("imran@aerionix.demo");      // stores
  const ananya = await User.login("ananya@aerionix.demo");    // finance
  const project = await val(`select id from projects where code='PRJ-ESC2'`);
  const part = await val(`select id, on_hand from parts where sku='ESC-CASE-6063'`);
  const startStock = Number(part.on_hand);

  let prId = "", rfqId = "", poId = "", approvalId = "";
  await t.test("engineer raises a purchase request against the project", async () => {
    const r = await priya.post("/api/purchasing/requests", { title: "ESC casings for Gen-2 pilot production", project_id: project.id, needed_by: "2027-02-15",
      justification: "Pilot run of 20,000 ESCs", lines: [{ part_id: part.id, description: "ESC casing, aluminium 6063-T6, anodised", qty: 20000, uom: "pcs", est_unit_price: 170 }] });
    assert.equal(r.status, 200, r.text);
    prId = r.json.id;
    const pr = await val(`select status, department_id from purchase_requests where id=$1`, [prId]);
    assert.equal(pr.status, "submitted");
  });

  await t.test("engineer cannot run the RFQ (procurement only)", async () => {
    const v = await val(`select id from vendors where name='Udupi Precision Machining'`);
    const r = await priya.post(`/api/purchasing/requests/${prId}/rfq`, { vendor_ids: [v.id] });
    assert.equal(r.status, 403);
  });

  await t.test("procurement compares three quotes on delivered cost, capacity, lead time and one-time charges", async () => {
    const vs = await Promise.all(["Udupi Precision Machining", "Peenya Alu Extrusions", "Coimbatore CNC Works"].map((n) => val(`select id from vendors where name=$1`, [n])));
    const r = await sneha.post(`/api/purchasing/requests/${prId}/rfq`, { vendor_ids: vs.map((v) => v.id), due_date: "2026-12-21" });
    assert.equal(r.status, 200, r.text);
    rfqId = r.json.id;
    const quotes = [
      { vendor_id: vs[0].id, unit_price: 182, freight: 15000, packaging: 8000, tooling_cost: 120000, sample_cost: 15000, lead_time_days: 21, monthly_capacity: 6000, moq: 1000, exclusions: "Colours other than black anodise" },
      { vendor_id: vs[1].id, unit_price: 158, freight: 42000, packaging: 12000, tooling_cost: 350000, sample_cost: 10000, lead_time_days: 35, monthly_capacity: 10000, moq: 5000, exclusions: "Dimensional inspection report charged extra" },
      { vendor_id: vs[2].id, unit_price: 175, freight: 38000, packaging: 6000, tooling_cost: 90000, sample_cost: 20000, lead_time_days: 28, monthly_capacity: 4000, moq: 2000, payment_terms: "50% advance" },
    ];
    for (const qt of quotes) { const x = await sneha.post(`/api/purchasing/rfqs/${rfqId}/quotes`, qt); assert.equal(x.status, 200, x.text); }
    const page = await sneha.page(`/purchasing/requests/${prId}`);
    assert.equal(page.status, 200);
    for (const s of ["Delivered cost per unit", "Monthly capacity", "Lead time to first delivery", "One-time charges total", "Exclusions", "₹35,74,000"]) assert.ok(page.text.includes(s), `comparison shows ${s}`);
  });

  await t.test("procurement selects the lowest total delivered cost; it goes to approval", async () => {
    const qt = await val(`select qt.id from quotes qt join vendors v on v.id=qt.vendor_id where qt.rfq_id=$1 and v.name='Peenya Alu Extrusions'`, [rfqId]);
    const r = await sneha.post(`/api/purchasing/rfqs/${rfqId}/select`, { quote_id: qt.id, comment: "Lowest total delivered cost incl. tooling; 10k/month capacity covers the pilot in 2 months" });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.total, 3574000);
    approvalId = r.json.approval_request_id;
    const steps = await val(`select array_agg(u.email order by s.step_no) emails from approval_steps s join users u on u.id=s.approver_id where s.request_id=$1`, [approvalId]);
    assert.deepEqual(steps.emails, ["rohan@aerionix.demo", "meera@aerionix.demo"], "department head then management (≥ ₹2L threshold)");
  });

  await t.test("nobody can skip a step or approve their own request", async () => {
    assert.equal((await meera.post(`/api/approvals/${approvalId}`, { action: "approve" })).status, 403, "management must wait for step 1");
    assert.equal((await sneha.post(`/api/approvals/${approvalId}`, { action: "approve" })).status, 403, "requester can't self-approve");
    assert.equal((await rohan.post(`/api/approvals/${approvalId}`, { action: "reject" })).status, 422, "rejection needs a reason");
  });

  await t.test("department head and management approve; the PR becomes approved", async () => {
    const inbox = await rohan.page("/approvals");
    assert.ok(inbox.text.includes("ESC casings for Gen-2 pilot production"), "appears in Rohan's approvals inbox");
    assert.equal((await rohan.post(`/api/approvals/${approvalId}`, { action: "approve", comment: "Technically fine" })).json.status, "pending");
    const r = await meera.post(`/api/approvals/${approvalId}`, { action: "approve", comment: "Approved within budget" });
    assert.equal(r.json.status, "approved");
    assert.equal((await val(`select status from purchase_requests where id=$1`, [prId])).status, "approved");
  });

  await t.test("stores cannot issue a PO; procurement issues it in the legal entity's name", async () => {
    assert.equal((await imran.post(`/api/purchasing/requests/${prId}/po`, {})).status, 403);
    const r = await sneha.post(`/api/purchasing/requests/${prId}/po`, {});
    assert.equal(r.status, 200, r.text);
    poId = r.json.id;
    const again = await sneha.post(`/api/purchasing/requests/${prId}/po`, {});
    assert.equal(again.json.id, poId, "re-issuing returns the same PO, not a duplicate");
    const po = await val(`select legal_entity_name, subtotal, status from purchase_orders where id=$1`, [poId]);
    assert.equal(po.legal_entity_name, "Redinium Technologies Private Limited");
    assert.equal(Number(po.subtotal), 3574000);
    assert.equal(po.status, "issued");
  });

  const k = key();
  await t.test("stores receives 5,000 units: stock +5,000 exactly, 15,000 outstanding", async () => {
    const line = await val(`select id from po_lines where po_id=$1 and kind='item'`, [poId]);
    const r = await imran.post(`/api/purchasing/orders/${poId}/receipts`, { received_on: "2026-12-14", delivery_note: "DC-4471", lines: [{ po_line_id: line.id, qty_received: 5000 }] }, k);
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.outstanding, 15000);
    assert.equal(Number((await val(`select on_hand from parts where id=$1`, [part.id])).on_hand), startStock + 5000);
    assert.equal((await val(`select status from purchase_orders where id=$1`, [poId])).status, "partially_received");
  });

  await t.test("retrying the same receipt (and a concurrent double-click) leaves stock unchanged", async () => {
    const line = await val(`select id from po_lines where po_id=$1 and kind='item'`, [poId]);
    const body = { received_on: "2026-12-14", lines: [{ po_line_id: line.id, qty_received: 5000 }] };
    const [a, b] = await Promise.all([imran.post(`/api/purchasing/orders/${poId}/receipts`, body, k), imran.post(`/api/purchasing/orders/${poId}/receipts`, body, k)]);
    assert.equal(a.json.replayed, true); assert.equal(b.json.replayed, true);
    assert.equal(Number((await val(`select on_hand from parts where id=$1`, [part.id])).on_hand), startStock + 5000);
    assert.equal(Number((await val(`select count(*) n from goods_receipts where po_id=$1`, [poId])).n), 1);
    assert.equal(Number((await val(`select count(*) n from stock_movements where ref_type='goods_receipt' and part_id=$1`, [part.id])).n), 1);
    const over = await imran.post(`/api/purchasing/orders/${poId}/receipts`, { received_on: "2026-12-14", lines: [{ po_line_id: line.id, qty_received: 15001 }] }, key());
    assert.equal(over.status, 409, "can't receive more than outstanding");
  });

  await t.test("project owner sees the delivery", async () => {
    const n = await val(`select title, body from notifications n join users u on u.id=n.user_id where u.email='rohan@aerionix.demo' and n.kind='delivery' order by n.created_at desc limit 1`);
    assert.match(n.title, /Delivery received/);
    assert.match(n.body, /5,000 pcs/);
    assert.match(n.body, /15,000 outstanding/);
    const page = await rohan.page(`/projects/${project.id}`);
    assert.equal(page.status, 200);
    assert.ok(page.text.includes("15,000"), "project page shows outstanding quantity");
  });

  await t.test("finance records the supplier bill; report reconciles billed vs remaining commitment without double counting", async () => {
    const lines = await (await import("./helpers")).db().then(async (c) => { const r = await c.query(`select id, kind, description from po_lines where po_id=$1`, [poId]); await c.end(); return r.rows; });
    const item = lines.find((l) => l.kind === "item"), tooling = lines.find((l) => /Tooling/.test(l.description)), samples = lines.find((l) => /Samples/.test(l.description));
    const over = await ananya.post(`/api/finance/bills`, { po_id: poId, bill_number: "PAE/24-25/0918", bill_date: "2026-12-14", lines: [{ po_line_id: item.id, qty: 6000 }] }, key());
    assert.equal(over.status, 409, "can't bill more than received");
    const bk = key();
    const r = await ananya.post(`/api/finance/bills`, { po_id: poId, bill_number: "PAE/24-25/0918", bill_date: "2026-12-14", lines: [{ po_line_id: item.id, qty: 5000 }, { po_line_id: tooling.id, qty: 1 }, { po_line_id: samples.id, qty: 1 }] }, bk);
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.subtotal, 790000 + 350000 + 10000);
    const again = await ananya.post(`/api/finance/bills`, { po_id: poId, bill_number: "PAE/24-25/0918", bill_date: "2026-12-14", lines: [{ po_line_id: item.id, qty: 5000 }] }, bk);
    assert.equal(again.json.replayed, true);
    const f = (await rohan.get(`/api/projects/${project.id}/financials`)).json;
    assert.equal(f.committed, 3574000);
    assert.equal(f.billed, 1150000);
    assert.equal(f.open_commitment, 3574000 - 1150000);
    assert.equal(f.billed_at_po_price + f.open_commitment, f.committed, "billed + remaining commitment = total commitment");
    assert.equal(f.forecast, f.actual_cost + f.open_commitment);
    assert.equal(f.received_not_billed, 0);
    const pay = key();
    const bill = await val(`select id, total from vendor_bills where po_id=$1`, [poId]);
    assert.equal((await ananya.post(`/api/finance/bills/${bill.id}/payments`, { amount: 500000, paid_on: "2026-12-14", method: "NEFT", reference: "UTR-DEMO-77" }, pay)).status, 200);
    await ananya.post(`/api/finance/bills/${bill.id}/payments`, { amount: 500000, paid_on: "2026-12-14" }, pay);
    assert.equal(Number((await val(`select amount_paid from vendor_bills where id=$1`, [bill.id])).amount_paid), 500000, "retried payment not duplicated");
    const f2 = (await rohan.get(`/api/projects/${project.id}/financials`)).json;
    assert.equal(f2.cash_paid - f.cash_paid, 500000);
  });
});
