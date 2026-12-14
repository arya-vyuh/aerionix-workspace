import { notFound } from "next/navigation";
import { need, needModule } from "@/lib/page";
import { q, one } from "@/lib/db";
import { can } from "@/lib/ctx";
import { date, inr, qty } from "@/lib/format";
import { PrintButton } from "@/components/print-button";
import { poScopeSql } from "@/lib/services/purchasing";

/** Printable purchase order, issued in the name of the legal entity stored on the PO at issue time. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await need(); needModule(ctx, "purchasing");
  if (!can(ctx, "purchasing.read")) notFound();
  const { id } = await params;
  const sp: unknown[] = [id, ctx.company.id];
  const po = await one(`select po.*, v.name vendor_name, v.city vendor_city, v.state vendor_state, v.gstin vendor_gstin, v.contact_name, v.email vendor_email, p.code project_code, u.name issued_by_name
                        from purchase_orders po join vendors v on v.id=po.vendor_id left join projects p on p.id=po.project_id left join users u on u.id=po.issued_by where po.id=$1 and po.company_id=$2 and ${poScopeSql(ctx, sp)}`, sp).catch(() => null);
  if (!po) notFound();
  const lines = await q(`select * from po_lines where po_id=$1 order by kind desc, description`, [id]);
  return <div className="content narrow print-doc">
    <div className="btn-row no-print" style={{ marginBottom: 16 }}><a className="btn ghost" href={`/purchasing/orders/${id}`}>Back to PO</a><PrintButton /></div>
    <article className="card" style={{ padding: 32 }}>
      <header style={{ display: "flex", justifyContent: "space-between", gap: 24, flexWrap: "wrap" }}>
        <div><h1 style={{ margin: 0 }}>{po.legal_entity_name}</h1>{po.legal_entity_address && <p className="muted" style={{ whiteSpace: "pre-line", margin: "4px 0" }}>{po.legal_entity_address}</p>}{po.legal_entity_gstin && <p style={{ margin: 0 }}>GSTIN {po.legal_entity_gstin}</p>}</div>
        <div style={{ textAlign: "right" }}><h2 style={{ margin: 0 }}>Purchase order</h2><p style={{ margin: "4px 0" }}><strong>{po.number}</strong></p><p style={{ margin: 0 }}>Date {date(po.issue_date)}</p>{po.expected_date && <p style={{ margin: 0 }}>Delivery by {date(po.expected_date)}</p>}</div>
      </header>
      <hr />
      <div className="grid g2">
        <div><h3>Supplier</h3><p style={{ margin: 0 }}><strong>{po.vendor_name}</strong><br />{[po.vendor_city, po.vendor_state].filter(Boolean).join(", ")}{po.vendor_gstin && <><br />GSTIN {po.vendor_gstin}</>}{po.contact_name && <><br />Attn: {po.contact_name}</>}</p></div>
        <div><h3>Ship to</h3><p style={{ margin: 0, whiteSpace: "pre-line" }}>{po.ship_to ?? po.legal_entity_address ?? "—"}</p>{po.project_code && <p>Project reference: {po.project_code}</p>}</div>
      </div>
      <table className="t" style={{ marginTop: 24 }}>
        <thead><tr><th>Description</th><th className="num">Qty</th><th className="num">Unit price</th><th className="num">Amount</th></tr></thead>
        <tbody>{lines.map((l) => <tr key={l.id}><td>{l.description}</td><td className="num">{qty(l.qty_ordered)}</td><td className="num">{inr(l.unit_price, { decimals: 2 })}</td><td className="num">{inr(Number(l.qty_ordered) * Number(l.unit_price))}</td></tr>)}</tbody>
        <tfoot>
          <tr><td colSpan={3}>Subtotal</td><td className="num">{inr(po.subtotal)}</td></tr>
          <tr><td colSpan={3}>GST ({Number(po.gst_rate)}%)</td><td className="num">{inr(po.tax)}</td></tr>
          <tr><td colSpan={3}><strong>Total</strong></td><td className="num"><strong>{inr(po.total)}</strong></td></tr>
        </tfoot>
      </table>
      {po.payment_terms && <p><strong>Payment terms:</strong> {po.payment_terms}</p>}
      <p className="subtle">Please quote {po.number} on all invoices and delivery challans. Partial deliveries are accepted; invoices are paid only for quantities received.</p>
      <p style={{ marginTop: 48 }}>For {po.legal_entity_name}<br /><br />Authorised signatory ({po.issued_by_name})</p>
    </article>
  </div>;
}
