import { notFound } from "next/navigation";
import { need, needModule } from "@/lib/page";
import { q, one } from "@/lib/db";
import { can } from "@/lib/ctx";
import { getPR, quoteEconomics } from "@/lib/services/purchasing";
import { PageHead, Status, Table, Card } from "@/components/ui";
import { ActionButton } from "@/components/client";
import { ApprovalPanel } from "@/components/approval-panel";
import { QuoteForm, RfqForm } from "@/components/purchasing-client";
import { date, inr, qty } from "@/lib/format";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await need(); needModule(ctx, "purchasing");
  const { id } = await params;
  const pr = await getPR(ctx, id).catch(() => null);
  if (!pr) notFound();
  const lines = await q(`select l.*, p.sku from purchase_request_lines l left join parts p on p.id=l.part_id where pr_id=$1`, [id]);
  const reqQty = lines.reduce((s, l) => s + Number(l.qty), 0);
  const rfq = await one(`select * from rfqs where pr_id=$1 and status<>'cancelled' order by created_at desc limit 1`, [id]);
  const quotes = rfq ? await q(`select qt.*, v.name vendor_name from quotes qt join vendors v on v.id=qt.vendor_id where qt.rfq_id=$1 order by v.name`, [rfq.id]) : [];
  const po = await one(`select id, number, status from purchase_orders where pr_id=$1 and status<>'cancelled'`, [id]);
  const poLines = po ? await q(`select * from po_lines where po_id=$1 and kind='item'`, [po.id]) : [];
  const buyer = can(ctx, "purchasing.buy");
  const partId = lines[0]?.part_id;
  const vendors = buyer && !rfq ? await q(`select v.id, v.name, v.city, array_to_string(v.capabilities, ', ') caps, vp.moq, vp.lead_time_days lead from vendors v left join vendor_parts vp on vp.vendor_id=v.id and vp.part_id=$2
                                          where v.company_id=$1 and v.status='active' order by (vp.part_id is null), v.name`, [ctx.company.id, partId ?? null]) : [];
  const rfqVendors = rfq && buyer ? await q(`select id, name from vendors where company_id=$1 and status='active' order by name`, [ctx.company.id]) : [];
  const econ = quotes.map((qt) => ({ qt, e: quoteEconomics(qt, reqQty) }));
  const best = (f: (x: (typeof econ)[number]) => number | null, dir: "min" | "max") => {
    const vals = econ.map(f).filter((v): v is number => v != null);
    if (!vals.length) return null;
    return dir === "min" ? Math.min(...vals) : Math.max(...vals);
  };
  const bTotal = best((x) => x.e.total, "min"), bDel = best((x) => x.e.deliveredUnit, "min"), bUnit = best((x) => Number(x.qt.unit_price), "min"), bLead = best((x) => x.qt.lead_time_days, "min"), bCap = best((x) => x.qt.monthly_capacity, "max"), bOne = best((x) => x.e.oneTime, "min"), bDays = best((x) => x.e.daysToComplete, "min");
  const received = poLines.reduce((s, l) => s + Number(l.qty_received), 0), ordered = poLines.reduce((s, l) => s + Number(l.qty_ordered), 0);

  return <div className="content">
    <PageHead title={<>{pr.number} <span className="muted" style={{ fontWeight: 400 }}>{pr.title}</span></>} crumbs={[{ href: "/purchasing", label: "Purchasing" }]}
      meta={<span className="btn-row"><Status s={pr.status} /> <span>Raised by {pr.requester_name} on {date(pr.created_at)}</span>{pr.project_code && <a className="link" href={`/projects/${pr.project_id}`}>{pr.project_code} {pr.project_name}</a>}</span>}
      actions={po ? <a className="btn primary" href={`/purchasing/orders/${po.id}`}>Open {po.number}</a> :
        buyer && pr.status === "approved" ? <ActionButton url={`/api/purchasing/requests/${id}/po`} label="Issue purchase order" variant="primary" redirect="/purchasing/orders/{id}" confirm={`Issue a PO in the name of ${ctx.company.legal_name}?`} /> : undefined} />
    <div className="split">
      <div className="stack">
        <Card title="What's requested">
          <Table head={["Item", "#Quantity", "#Est. unit price", "Needed by"]}>
            {lines.map((l) => <tr key={l.id}><td>{l.sku ? <span className="mono">{l.sku} </span> : null}{l.description}</td><td className="num">{qty(l.qty)} {l.uom}</td><td className="num">{l.est_unit_price ? inr(l.est_unit_price) : "—"}</td><td>{date(pr.needed_by)}</td></tr>)}
          </Table>
          {pr.justification && <p style={{ marginTop: 12 }}><span className="subtle">Justification: </span>{pr.justification}</p>}
        </Card>

        {po && <Card title="Delivery status">
          <p><strong>{qty(received)}</strong> of {qty(ordered)} received · <strong>{qty(ordered - received)}</strong> outstanding on <a className="link" href={`/purchasing/orders/${po.id}`}>{po.number}</a> <Status s={po.status} /></p>
        </Card>}

        {!rfq && buyer && ["submitted", "sourcing"].includes(pr.status) && <Card title="Request quotes (RFQ)"><RfqForm prId={id} vendors={vendors} /></Card>}
        {!rfq && !buyer && <Card title="Sourcing"><p className="muted">Waiting on Procurement to request quotes.</p></Card>}

        {rfq && <Card title={<>Quote comparison <span className="subtle">{rfq.number} · delivered to {rfq.delivery_location}</span></>}>
          {econ.length === 0 ? <p className="muted">No quotes yet.</p> : <>
            <p className="subtle">All amounts before GST for {qty(reqQty)} units. ★ marks the best value in each row. Delivered cost = units × unit price + freight, packaging and duties to Manipal.</p>
            <div className="table-wrap"><table className="t"><caption className="sr-only">Quote comparison</caption>
              <thead><tr><th scope="col">Measure</th>{econ.map(({ qt }) => <th scope="col" className="num" key={qt.id}>{qt.vendor_name}{qt.status === "selected" && <><br /><Status s="selected" /></>}</th>)}</tr></thead>
              <tbody>
                <tr><th scope="row">Unit price (ex-works)</th>{econ.map(({ qt }) => <td key={qt.id} className={`num ${Number(qt.unit_price) === bUnit && econ.length > 1 ? "best" : ""}`}>{inr(qt.unit_price)}</td>)}</tr>
                <tr><th scope="row">Freight + packaging + duties</th>{econ.map(({ qt, e }) => <td key={qt.id} className="num">{inr(e.logistics)}</td>)}</tr>
                <tr><th scope="row">Delivered cost per unit</th>{econ.map(({ qt, e }) => <td key={qt.id} className={`num ${e.deliveredUnit === bDel && econ.length > 1 ? "best" : ""}`}>{inr(e.deliveredUnit)}</td>)}</tr>
                <tr><th scope="row">Delivered cost, {qty(reqQty)} units</th>{econ.map(({ qt, e }) => <td key={qt.id} className="num">{inr(e.delivered, { decimals: 0 })}</td>)}</tr>
                <tr><th scope="row">Tooling</th>{econ.map(({ qt }) => <td key={qt.id} className="num">{inr(qt.tooling_cost, { decimals: 0 })}</td>)}</tr>
                <tr><th scope="row">Samples</th>{econ.map(({ qt }) => <td key={qt.id} className="num">{inr(qt.sample_cost, { decimals: 0 })}</td>)}</tr>
                <tr><th scope="row">One-time charges total</th>{econ.map(({ qt, e }) => <td key={qt.id} className={`num ${e.oneTime === bOne && econ.length > 1 ? "best" : ""}`}>{inr(e.oneTime, { decimals: 0 })}</td>)}</tr>
                <tr><th scope="row"><strong>Total delivered incl. one-time</strong></th>{econ.map(({ qt, e }) => <td key={qt.id} className={`num ${e.total === bTotal && econ.length > 1 ? "best" : ""}`}><strong>{inr(e.total, { decimals: 0 })}</strong>{e.total === bTotal && econ.length > 1 ? " ★" : ""}</td>)}</tr>
                <tr><th scope="row">Lead time to first delivery</th>{econ.map(({ qt }) => <td key={qt.id} className={`num ${qt.lead_time_days === bLead && econ.length > 1 ? "best" : ""}`}>{qt.lead_time_days != null ? `${qt.lead_time_days} days` : "—"}</td>)}</tr>
                <tr><th scope="row">Monthly capacity</th>{econ.map(({ qt }) => <td key={qt.id} className={`num ${qt.monthly_capacity === bCap && econ.length > 1 ? "best" : ""}`}>{qt.monthly_capacity ? qty(qt.monthly_capacity) : "—"}</td>)}</tr>
                <tr><th scope="row">Months to deliver all</th>{econ.map(({ qt, e }) => <td key={qt.id} className="num">{e.monthsToFulfil ?? "—"}</td>)}</tr>
                <tr><th scope="row">Est. days to complete</th>{econ.map(({ qt, e }) => <td key={qt.id} className={`num ${e.daysToComplete === bDays && econ.length > 1 ? "best" : ""}`}>{e.daysToComplete ?? "—"}</td>)}</tr>
                <tr><th scope="row">MOQ</th>{econ.map(({ qt, e }) => <td key={qt.id} className="num">{qt.moq ? qty(qt.moq) : "—"}{!e.moqOk && <><br /><span className="badge bad">Above request qty</span></>}</td>)}</tr>
                <tr><th scope="row">Payment terms</th>{econ.map(({ qt }) => <td key={qt.id} className="num">{qt.payment_terms ?? "—"}</td>)}</tr>
                <tr><th scope="row">Exclusions</th>{econ.map(({ qt }) => <td key={qt.id} style={{ maxWidth: 220 }}>{qt.exclusions ?? "None stated"}</td>)}</tr>
                <tr><th scope="row">GST ({econ[0].qt.gst_rate}%) on total</th>{econ.map(({ qt, e }) => <td key={qt.id} className="num">{inr(e.gst, { decimals: 0 })}</td>)}</tr>
                {buyer && rfq.status === "evaluating" && <tr><th scope="row">Select</th>{econ.map(({ qt }) => <td key={qt.id} className="num">
                  <ActionButton url={`/api/purchasing/rfqs/${rfq.id}/select`} body={{ quote_id: qt.id }} label="Select & send for approval" small variant="primary" reasonLabel={`Why ${qt.vendor_name}? (shown to approvers)`} />
                </td>)}</tr>}
              </tbody></table></div>
          </>}
          {buyer && rfq.status !== "awarded" && <details style={{ marginTop: 16 }} open={econ.length < 3}><summary><strong>Enter a vendor quote</strong></summary><div style={{ marginTop: 12 }}><QuoteForm rfqId={rfq.id} qty={reqQty} vendors={rfqVendors} /></div></details>}
        </Card>}
      </div>
      <div className="stack">
        <ApprovalPanel ctx={ctx} id={pr.approval_request_id} />
        {!pr.approval_request_id && <Card title="Approval"><p className="muted">Starts when Procurement selects a quote. Purchases from ₹2,00,000 also need Management approval (configurable in Settings).</p></Card>}
        <Card title="Legal entity"><p style={{ margin: 0 }}>{ctx.company.legal_name}</p><p className="subtle">{ctx.company.legal_address}</p></Card>
      </div>
    </div>
  </div>;
}
