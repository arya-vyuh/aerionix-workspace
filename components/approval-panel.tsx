import { approvalDetail } from "@/lib/approvals";
import { Ctx } from "@/lib/ctx";
import { one } from "@/lib/db";
import { dateTime, inr } from "@/lib/format";
import { ActionButton } from "./client";
import { Status } from "./ui";

/** Shows who owns the request now, the next action, full history, and the buttons this viewer may use. */
export async function ApprovalPanel({ ctx, id, hideActions }: { ctx: Ctx; id: string | null; hideActions?: boolean }) {
  if (!id) return null;
  const a = await approvalDetail(ctx.company.id, id);
  if (!a) return null;
  const pendingStep = a.steps.find((s: any) => s.round === a.round && s.status === "pending");
  const deleg = pendingStep ? await one(`select 1 from delegations where company_id=$1 and from_user_id=$2 and to_user_id=$3 and current_date between starts_on and ends_on`, [ctx.company.id, pendingStep.approver_id, ctx.user.id]) : null;
  const canAct = !!pendingStep && a.requester_id !== ctx.user.id && (pendingStep.approver_id === ctx.user.id || pendingStep.delegate_id === ctx.user.id || !!deleg);
  const isRequester = a.requester_id === ctx.user.id;
  return (
    <section className="card" aria-labelledby={`ap-${id}`}>
      <div className="card-head"><h2 id={`ap-${id}`}>Approval</h2><Status s={a.status} /></div>
      <dl className="props">
        <dt>Requested by</dt><dd>{a.requester_name}</dd>
        {a.amount != null && <><dt>Amount</dt><dd>{inr(a.amount)}</dd></>}
        <dt>Waiting on</dt><dd><strong>{a.current_owner ?? "No one"}</strong></dd>
        <dt>Next action</dt><dd>{a.next_action}</dd>
      </dl>
      {!hideActions && canAct && <div className="btn-row" style={{ marginTop: 12 }}>
        <ActionButton url={`/api/approvals/${id}`} body={{ action: "approve" }} label="Approve" variant="primary" done="Approved." />
        <ActionButton url={`/api/approvals/${id}`} body={{ action: "reject" }} label="Reject" variant="danger" reasonLabel="Reason for rejection (shared with the requester)" reasonRequired done="Rejected." />
      </div>}
      {!hideActions && isRequester && a.status === "pending" && <div style={{ marginTop: 12 }}><ActionButton url={`/api/approvals/${id}`} body={{ action: "withdraw" }} label="Withdraw request" variant="ghost" confirm="Withdraw this request? You can submit a new one later." /></div>}
      {!hideActions && isRequester && a.status === "rejected" && a.kind !== "purchase" && <div style={{ marginTop: 12 }}><ActionButton url={`/api/approvals/${id}`} body={{ action: "resubmit" }} label="Resubmit" variant="primary" reasonLabel="What changed?" /></div>}
      <h3 style={{ marginTop: 16 }}>Steps</h3>
      <ol className="steps">
        {a.steps.map((s: any) => <li key={s.id}>
          <span aria-hidden="true">{s.status === "approved" ? "✓" : s.status === "rejected" ? "✕" : s.status === "pending" ? "●" : "○"}</span>
          <span><strong>{s.name}</strong> · {s.approver_name}{s.delegate_name ? ` (delegate: ${s.delegate_name})` : ""}{a.round > 1 ? ` · round ${s.round}` : ""}<br />
            <span className="subtle"><Status s={s.status === "waiting" ? "todo" : s.status} text={s.status} />{s.acted_at ? ` ${s.acted_by_name} · ${dateTime(s.acted_at)}` : ""}{s.comment ? ` · “${s.comment}”` : ""}</span></span>
        </li>)}
      </ol>
      <details style={{ marginTop: 8 }}><summary className="subtle">Full history ({a.events.length})</summary>
        <ul className="feed">{a.events.map((e: any) => <li key={e.id}><strong>{e.actor_name ?? "System"}</strong> {e.action}{e.comment ? `: ${e.comment}` : ""} <span className="subtle">· {dateTime(e.at)}</span></li>)}</ul>
      </details>
    </section>);
}
