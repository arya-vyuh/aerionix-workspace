import { need, SP } from "@/lib/page";
import { q } from "@/lib/db";
import { INBOX_SQL } from "@/lib/approvals";
import { APPROVAL_KIND_MODULE, ApprovalKind } from "@/lib/catalog";
import { PageHead, Status, Table, Empty, Tabs } from "@/components/ui";
import { ActionButton } from "@/components/client";
import { dateTime, inr, label, rel } from "@/lib/format";
export const metadata = { title: "Approvals" };

/** One shared inbox for leave, expenses, purchases, documents and attendance. */
export default async function Page({ searchParams }: { searchParams: SP }) {
  const ctx = await need();
  const sp = await searchParams;
  const tab = sp.tab ?? "inbox";
  const inbox = (await q(`${INBOX_SQL} order by a.created_at`, [ctx.company.id, ctx.user.id])).filter((r) => ctx.modules.has(APPROVAL_KIND_MODULE[r.kind as ApprovalKind]));
  const mine = await q(`select a.*, (select u.name from approval_steps s join users u on u.id=s.approver_id where s.request_id=a.id and s.round=a.round and s.status='pending' limit 1) waiting_on
                        from approval_requests a where a.company_id=$1 and a.requester_id=$2 order by a.updated_at desc limit 100`, [ctx.company.id, ctx.user.id]);
  const done = await q(`select a.*, s.status my_decision, s.acted_at, u.name requester_name from approval_steps s join approval_requests a on a.id=s.request_id join users u on u.id=a.requester_id
                        where a.company_id=$1 and s.acted_by=$2 order by s.acted_at desc limit 50`, [ctx.company.id, ctx.user.id]);
  return <div className="content">
    <PageHead title="Approvals" meta="Everything waiting on you, in one place. Requests you raised show who they're waiting on." />
    <Tabs current={`/approvals?tab=${tab}`} items={[{ href: "/approvals?tab=inbox", label: "Waiting on me", count: inbox.length }, { href: "/approvals?tab=mine", label: "My requests", count: mine.filter((m) => m.status === "pending").length }, { href: "/approvals?tab=done", label: "Decided by me" }]} />
    {tab === "inbox" && (inbox.length === 0 ? <Empty title="You're all caught up">New requests that need your decision will appear here.</Empty> :
      <Table head={["Request", "Type", "From", "Step", "#Amount", "Waiting", ""]} caption="Approvals waiting on me">
        {inbox.map((r) => <tr key={r.id}>
          <td><a className="row-link" href={`/approvals/${r.id}`}>{r.title}</a>{r.approver_id !== ctx.user.id && <div className="subtle">As delegate</div>}</td>
          <td>{label(r.kind)}</td><td>{r.requester_name}</td><td>{r.step_name}</td><td className="num">{r.amount != null ? inr(r.amount, { decimals: 0 }) : "—"}</td><td>{rel(r.created_at)}</td>
          <td><div className="btn-row" style={{ flexWrap: "nowrap" }}>
            <ActionButton url={`/api/approvals/${r.id}`} body={{ action: "approve" }} label="Approve" variant="primary" small done="Approved." />
            <a className="btn sm" href={`/approvals/${r.id}`}>Review</a></div></td>
        </tr>)}
      </Table>)}
    {tab === "mine" && (mine.length === 0 ? <Empty title="No requests yet" /> :
      <Table head={["Request", "Type", "Status", "Waiting on", "Updated"]}>
        {mine.map((r) => <tr key={r.id}><td><a className="row-link" href={`/approvals/${r.id}`}>{r.title}</a></td><td>{label(r.kind)}</td><td><Status s={r.status} /></td><td>{r.waiting_on ?? (r.status === "rejected" ? "You (edit and resubmit)" : "—")}</td><td>{dateTime(r.updated_at)}</td></tr>)}
      </Table>)}
    {tab === "done" && (done.length === 0 ? <Empty title="No decisions yet" /> :
      <Table head={["Request", "From", "Your decision", "When"]}>
        {done.map((r) => <tr key={r.id + r.acted_at}><td><a className="row-link" href={`/approvals/${r.id}`}>{r.title}</a></td><td>{r.requester_name}</td><td><Status s={r.my_decision} /></td><td>{dateTime(r.acted_at)}</td></tr>)}
      </Table>)}
  </div>;
}
