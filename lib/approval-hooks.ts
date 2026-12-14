import { PoolClient } from "pg";
import type { Ctx } from "./ctx";
import { one, q } from "./db";
import { activity, audit, notify } from "./api";

type Decision = "approved" | "rejected" | "resubmitted" | "withdrawn";

/** Apply the outcome of an approval to its underlying record, inside the same transaction. */
export async function onDecision(c: PoolClient, ctx: Ctx, req: any, decision: Decision, comment: string | null) {
  const id = req.entity_id;
  switch (req.entity_type) {
    case "leave_request": {
      if (decision === "approved") {
        // Apply balance exactly once, guarded by balance_applied.
        const lr = await one(`update leave_requests set status='approved', balance_applied=true where id=$1 and balance_applied=false returning *`, [id], c);
        if (lr) {
          const year = Number(String(lr.start_date).slice(0, 4));
          await q(`insert into leave_balances(company_id, employee_id, leave_type_id, year, entitled, used)
                   values ($1,$2,$3,$4,0,$5)
                   on conflict (employee_id, leave_type_id, year) do update set used = leave_balances.used + excluded.used`,
            [lr.company_id, lr.employee_id, lr.leave_type_id, year, lr.days], c);
        }
      } else if (decision === "rejected") await q(`update leave_requests set status='rejected' where id=$1`, [id], c);
      else if (decision === "resubmitted") await q(`update leave_requests set status='pending' where id=$1`, [id], c);
      else if (decision === "withdrawn") await q(`update leave_requests set status='withdrawn' where id=$1`, [id], c);
      break;
    }
    case "expense": {
      const map: Record<Decision, string> = { approved: "approved", rejected: "rejected", resubmitted: "pending", withdrawn: "withdrawn" };
      const e = await one(`update expenses set status=$2 where id=$1 returning *`, [id, map[decision]], c);
      if (decision === "approved" && e) {
        const fin = await q(`select distinct ur.user_id from user_roles ur join roles r on r.id=ur.role_id where ur.company_id=$1 and 'finance.bills'=any(r.permissions)`, [ctx.company.id], c);
        await notify(c, ctx.company.id, fin.map((f) => f.user_id), { kind: "expense", title: `Expense approved for reimbursement: ₹${e.amount}`, link: `/finance/expenses` }, { exclude: ctx.user.id });
        if (e.project_id) await activity(c, ctx, e.project_id, "expense", id, `Expense approved: ${e.description} (₹${e.amount})`, `/finance/expenses`);
      }
      break;
    }
    case "purchase_request": {
      if (decision === "approved") {
        const pr = await one(`update purchase_requests set status='approved' where id=$1 returning *`, [id], c);
        const buyers = await q(`select distinct ur.user_id from user_roles ur join roles r on r.id=ur.role_id where ur.company_id=$1 and 'purchasing.buy'=any(r.permissions)`, [ctx.company.id], c);
        await notify(c, ctx.company.id, buyers.map((b) => b.user_id), { kind: "purchase", title: `Ready to issue PO: ${pr.number} ${pr.title}`, link: `/purchasing/requests/${id}` });
        if (pr.project_id) await activity(c, ctx, pr.project_id, "purchase_request", id, `Quote approved for ${pr.number}`, `/purchasing/requests/${id}`);
      } else if (decision === "rejected") {
        await q(`update purchase_requests set status='sourcing' where id=$1`, [id], c);
        await q(`update quotes set status='received' where status='selected' and rfq_id in (select id from rfqs where pr_id=$1)`, [id], c);
        await q(`update rfqs set status='evaluating' where pr_id=$1 and status='awarded'`, [id], c);
      } else if (decision === "resubmitted") {
        await q(`update purchase_requests set status='pending_approval' where id=$1`, [id], c);
      } else if (decision === "withdrawn") {
        await q(`update purchase_requests set status='sourcing' where id=$1`, [id], c);
        await q(`update quotes set status='received' where status='selected' and rfq_id in (select id from rfqs where pr_id=$1)`, [id], c);
      }
      break;
    }
    case "document": {
      const map: Record<Decision, string> = { approved: "approved", rejected: "rejected", resubmitted: "in_review", withdrawn: "draft" };
      await q(`update documents set status=$2, updated_at=now() where id=$1`, [id, map[decision]], c);
      break;
    }
    case "attendance_correction": {
      const map: Record<Decision, string> = { approved: "approved", rejected: "rejected", resubmitted: "pending", withdrawn: "withdrawn" };
      const cr = await one(`update attendance_corrections set status=$2 where id=$1 returning *`, [id, map[decision]], c);
      if (decision === "approved" && cr) {
        if (cr.session_id) {
          await q(`update attendance_sessions set check_in_at=$2, check_out_at=$3, corrected=true where id=$1`, [cr.session_id, cr.requested_check_in, cr.requested_check_out], c);
        } else {
          await q(`insert into attendance_sessions(company_id, employee_id, work_date, check_in_at, check_out_at, source, corrected)
                   values ($1,$2,$3,$4,$5,'correction',true)`, [cr.company_id, cr.employee_id, cr.work_date, cr.requested_check_in, cr.requested_check_out], c);
        }
      }
      break;
    }
    case "overtime_request": {
      const map: Record<Decision, string> = { approved: "approved", rejected: "rejected", resubmitted: "pending", withdrawn: "withdrawn" };
      await q(`update overtime_requests set status=$2 where id=$1`, [id, map[decision]], c);
      break;
    }
  }
  await audit(c, ctx, req.entity_type, id, `approval.${decision}`, comment ? { comment } : undefined);
}
