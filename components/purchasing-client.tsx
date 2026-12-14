"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { apiFetch } from "./client";

const newKey = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`);
function Msg({ m }: { m: { kind: string; text: string } | null }) {
  return m ? <div role={m.kind === "bad" ? "alert" : "status"} className={`alert ${m.kind}`}>{m.text}</div> : null;
}

export function RfqForm({ prId, vendors }: { prId: string; vendors: { id: string; name: string; city: string; caps: string; moq: number | null; lead: number | null }[] }) {
  const router = useRouter();
  const [sel, setSel] = useState<string[]>([]);
  const [due, setDue] = useState("");
  const [m, setM] = useState<{ kind: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form className="form" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setM(null);
      try { await apiFetch(`/api/purchasing/requests/${prId}/rfq`, { body: { vendor_ids: sel, due_date: due || null } }); router.refresh(); }
      catch (x: any) { setM({ kind: "bad", text: x.message }); } finally { setBusy(false); }
    }}>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="subtle" style={{ marginBottom: 6 }}>Vendors to invite</legend>
        <div className="table-wrap"><table className="t"><thead><tr><th scope="col"><span className="sr-only">Select</span></th><th scope="col">Vendor</th><th scope="col">Capabilities</th><th scope="col" className="num">MOQ</th><th scope="col" className="num">Lead time</th></tr></thead><tbody>
          {vendors.map((v) => <tr key={v.id}>
            <td><input type="checkbox" id={`v-${v.id}`} checked={sel.includes(v.id)} onChange={(e) => setSel((s) => e.target.checked ? [...s, v.id] : s.filter((x) => x !== v.id))} /></td>
            <td><label htmlFor={`v-${v.id}`}>{v.name}</label><div className="subtle">{v.city}</div></td><td className="subtle">{v.caps}</td>
            <td className="num">{v.moq?.toLocaleString("en-IN") ?? "—"}</td><td className="num">{v.lead ? `${v.lead} days` : "—"}</td></tr>)}
        </tbody></table></div>
      </fieldset>
      <div className="field" style={{ maxWidth: 220 }}><label htmlFor="rfq-due">Quotes due by</label><input id="rfq-due" type="date" value={due} onChange={(e) => setDue(e.target.value)} /></div>
      <Msg m={m} />
      <div><button className="btn primary" disabled={busy || !sel.length}>Start RFQ with {sel.length || "no"} vendor{sel.length === 1 ? "" : "s"}</button></div>
    </form>);
}

export function QuoteForm({ rfqId, vendors, qty }: { rfqId: string; vendors: { id: string; name: string }[]; qty: number }) {
  const router = useRouter();
  const [m, setM] = useState<{ kind: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const fields: [string, string, string?][] = [["unit_price", "Unit price (₹, ex-works)", "0.01"], ["freight", "Freight to Manipal (₹ total)"], ["packaging", "Packaging (₹ total)"], ["duties", "Duties / other landed (₹)"],
    ["tooling_cost", "Tooling, one-time (₹)"], ["sample_cost", "Samples, one-time (₹)"], ["other_one_time", "Other one-time (₹)"], ["lead_time_days", "Lead time to first delivery (days)", "1"],
    ["monthly_capacity", "Monthly capacity (units)", "1"], ["moq", "MOQ (units)", "1"], ["gst_rate", "GST %"]];
  return (
    <form className="form" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setM(null);
      const fd = new FormData(e.currentTarget);
      const b: any = { vendor_id: fd.get("vendor_id"), payment_terms: fd.get("payment_terms") || null, exclusions: fd.get("exclusions") || null, valid_until: fd.get("valid_until") || null };
      for (const [k] of fields) { const v = fd.get(k); if (v !== "" && v != null) b[k] = Number(v); }
      try { await apiFetch(`/api/purchasing/rfqs/${rfqId}/quotes`, { body: b }); setM({ kind: "ok", text: "Quote saved." }); (e.target as HTMLFormElement).reset(); router.refresh(); }
      catch (x: any) { setM({ kind: "bad", text: x.message }); } finally { setBusy(false); }
    }}>
      <p className="subtle">Enter or update a vendor's quote for {qty.toLocaleString("en-IN")} units. Saving again for the same vendor replaces their quote.</p>
      <div className="row">
        <div className="field"><label htmlFor="q-vendor">Vendor</label><select id="q-vendor" name="vendor_id" required defaultValue=""><option value="" disabled>Select…</option>{vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></div>
        {fields.map(([k, l, step]) => <div className="field" key={k}><label htmlFor={`q-${k}`}>{l}</label><input id={`q-${k}`} name={k} type="number" min="0" step={step ?? "0.01"} required={k === "unit_price"} defaultValue={k === "gst_rate" ? 18 : undefined} /></div>)}
        <div className="field"><label htmlFor="q-valid">Valid until</label><input id="q-valid" name="valid_until" type="date" /></div>
        <div className="field"><label htmlFor="q-terms">Payment terms</label><input id="q-terms" name="payment_terms" /></div>
      </div>
      <div className="field"><label htmlFor="q-excl">Exclusions (what the price does not include)</label><textarea id="q-excl" name="exclusions" placeholder="e.g. Anodising excluded; inspection report extra" /></div>
      <Msg m={m} />
      <div><button className="btn" disabled={busy}>{busy ? "Saving…" : "Save quote"}</button></div>
    </form>);
}

export function ReceiveForm({ poId, lines }: { poId: string; lines: { id: string; description: string; uom: string; ordered: number; received: number }[] }) {
  const router = useRouter();
  const key = useRef(newKey());
  const [vals, setVals] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [date, setDate] = useState(() => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10));
  const [m, setM] = useState<{ kind: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const open = lines.filter((l) => l.ordered > l.received);
  if (!open.length) return <p className="subtle">Everything on this PO has been received.</p>;
  return (
    <form className="form" onSubmit={async (e) => {
      e.preventDefault(); if (busy) return; setBusy(true); setM(null);
      try {
        const r = await apiFetch(`/api/purchasing/orders/${poId}/receipts`, { idem: key.current, body: { received_on: date, delivery_note: note || null, lines: open.map((l) => ({ po_line_id: l.id, qty_received: Number(vals[l.id] || 0) })) } });
        setM({ kind: "ok", text: r.replayed ? "This receipt was already recorded. Nothing changed." : `Recorded ${r.number}. ${r.outstanding.toLocaleString("en-IN")} still outstanding.` });
        key.current = newKey(); setVals({}); setNote(""); router.refresh();
      } catch (x: any) { setM({ kind: "bad", text: x.message }); } finally { setBusy(false); }
    }}>
      {open.map((l) => {
        const out = l.ordered - l.received;
        return <div className="field" key={l.id}>
          <label htmlFor={`r-${l.id}`}>{l.description}: quantity received now</label>
          <input id={`r-${l.id}`} type="number" inputMode="numeric" min="0" max={out} step="1" value={vals[l.id] ?? ""} onChange={(e) => setVals((s) => ({ ...s, [l.id]: e.target.value }))} />
          <span className="help">{out.toLocaleString("en-IN")} {l.uom} outstanding of {l.ordered.toLocaleString("en-IN")}</span>
        </div>;
      })}
      <div className="row">
        <div className="field"><label htmlFor="r-date">Received on</label><input id="r-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></div>
        <div className="field"><label htmlFor="r-dn">Delivery note / challan no.</label><input id="r-dn" value={note} onChange={(e) => setNote(e.target.value)} /></div>
      </div>
      <Msg m={m} />
      <div><button className="btn primary" disabled={busy}>{busy ? "Recording…" : "Record receipt"}</button></div>
    </form>);
}

export function BillForm({ poId, lines, gstRate }: { poId: string; gstRate: number; lines: { id: string; kind: string; description: string; uom: string; unit_price: number; billable: number }[] }) {
  const router = useRouter();
  const key = useRef(newKey());
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(lines.map((l) => [l.id, l.billable > 0 ? String(l.billable) : ""])));
  const [m, setM] = useState<{ kind: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const subtotal = lines.reduce((s, l) => s + Number(vals[l.id] || 0) * l.unit_price, 0);
  if (!lines.some((l) => l.billable > 0)) return <p className="subtle">Nothing left to bill: items are billed only after they are received.</p>;
  return (
    <form className="form" onSubmit={async (e) => {
      e.preventDefault(); if (busy) return; setBusy(true); setM(null);
      const fd = new FormData(e.currentTarget);
      try {
        const r = await apiFetch(`/api/finance/bills`, { idem: key.current, body: { po_id: poId, bill_number: fd.get("bill_number"), bill_date: fd.get("bill_date"), due_date: fd.get("due_date") || null, lines: lines.map((l) => ({ po_line_id: l.id, qty: Number(vals[l.id] || 0) })) } });
        setM({ kind: "ok", text: r.replayed ? "This bill was already recorded." : "Bill recorded." }); key.current = newKey(); router.refresh();
      } catch (x: any) { setM({ kind: "bad", text: x.message }); } finally { setBusy(false); }
    }}>
      <div className="row">
        <div className="field"><label htmlFor="b-no">Supplier bill number</label><input id="b-no" name="bill_number" required /></div>
        <div className="field"><label htmlFor="b-date">Bill date</label><input id="b-date" name="bill_date" type="date" required defaultValue={new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10)} /></div>
        <div className="field"><label htmlFor="b-due">Due date</label><input id="b-due" name="due_date" type="date" /></div>
      </div>
      <div className="table-wrap"><table className="t"><thead><tr><th scope="col">Line</th><th scope="col" className="num">Billable now</th><th scope="col" className="num">Qty on bill</th><th scope="col" className="num">Unit price</th><th scope="col" className="num">Amount</th></tr></thead><tbody>
        {lines.map((l) => <tr key={l.id}><td>{l.description}</td><td className="num">{l.billable.toLocaleString("en-IN")} {l.uom}</td>
          <td className="num"><label className="sr-only" htmlFor={`bq-${l.id}`}>Quantity billed for {l.description}</label><input id={`bq-${l.id}`} type="number" min="0" max={l.billable} step="any" style={{ width: 110 }} value={vals[l.id] ?? ""} onChange={(e) => setVals((s) => ({ ...s, [l.id]: e.target.value }))} disabled={l.billable <= 0} /></td>
          <td className="num">₹{l.unit_price.toLocaleString("en-IN")}</td><td className="num">₹{(Number(vals[l.id] || 0) * l.unit_price).toLocaleString("en-IN", { maximumFractionDigits: 2 })}</td></tr>)}
      </tbody><tfoot><tr><td colSpan={4}>Subtotal (GST {gstRate}% added: ₹{(subtotal * gstRate / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })})</td><td className="num">₹{subtotal.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</td></tr></tfoot></table></div>
      <Msg m={m} />
      <div><button className="btn primary" disabled={busy}>Record supplier bill</button></div>
    </form>);
}

export function StockForm({ parts, projects }: { parts: { value: string; label: string }[]; projects: { value: string; label: string }[] }) {
  const router = useRouter();
  const key = useRef(newKey());
  const [m, setM] = useState<{ kind: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form className="form" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setM(null);
      const fd = new FormData(e.currentTarget);
      try {
        const r = await apiFetch(`/api/purchasing/stock`, { idem: key.current, body: { part_id: fd.get("part_id"), qty: Number(fd.get("qty")), kind: fd.get("kind"), project_id: fd.get("project_id") || null, note: fd.get("note") || null } });
        setM({ kind: "ok", text: r.replayed ? "Already recorded." : `Done. On hand now ${Number(r.on_hand).toLocaleString("en-IN")}.` }); key.current = newKey(); router.refresh();
      } catch (x: any) { setM({ kind: "bad", text: x.message }); } finally { setBusy(false); }
    }}>
      <div className="row">
        <div className="field"><label htmlFor="s-kind">Movement</label><select id="s-kind" name="kind" defaultValue="issue"><option value="issue">Issue to project</option><option value="return">Return from project</option><option value="adjustment">Stock count adjustment (+/−)</option></select></div>
        <div className="field"><label htmlFor="s-part">Part</label><select id="s-part" name="part_id" required defaultValue=""><option value="" disabled>Select…</option>{parts.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</select></div>
        <div className="field"><label htmlFor="s-qty">Quantity</label><input id="s-qty" name="qty" type="number" step="any" required /></div>
        <div className="field"><label htmlFor="s-proj">Project</label><select id="s-proj" name="project_id" defaultValue=""><option value="">—</option>{projects.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</select></div>
      </div>
      <div className="field"><label htmlFor="s-note">Note</label><input id="s-note" name="note" /></div>
      <Msg m={m} />
      <div><button className="btn primary" disabled={busy}>Record movement</button></div>
    </form>);
}

export function PRForm({ parts, projects, defaultProject }: { parts: { value: string; label: string; uom: string; name: string }[]; projects: { value: string; label: string }[]; defaultProject?: string }) {
  const router = useRouter();
  const [part, setPart] = useState("");
  const [desc, setDesc] = useState("");
  const [m, setM] = useState<{ kind: string; text: string; fields?: any } | null>(null);
  const [busy, setBusy] = useState(false);
  const p = parts.find((x) => x.value === part);
  return (
    <form className="form" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setM(null);
      const fd = new FormData(e.currentTarget);
      try {
        const r = await apiFetch(`/api/purchasing/requests`, { body: { title: fd.get("title"), project_id: fd.get("project_id") || null, needed_by: fd.get("needed_by") || null, justification: fd.get("justification") || null,
          lines: [{ part_id: part || null, description: desc || p?.name || String(fd.get("title")), qty: Number(fd.get("qty")), uom: p?.uom ?? "pcs", est_unit_price: fd.get("est") ? Number(fd.get("est")) : null }] } });
        router.push(`/purchasing/requests/${r.id}`);
      } catch (x: any) { setM({ kind: "bad", text: x.message, fields: x.fields }); setBusy(false); }
    }}>
      <div className="field"><label htmlFor="pr-title">What do you need?</label><input id="pr-title" name="title" required placeholder="e.g. ESC casings for EVT and pilot production" /></div>
      <div className="row">
        <div className="field"><label htmlFor="pr-part">Catalogue part</label><select id="pr-part" value={part} onChange={(e) => { setPart(e.target.value); setDesc(""); }}><option value="">Not in catalogue</option>{parts.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}</select></div>
        <div className="field"><label htmlFor="pr-qty">Quantity{p ? ` (${p.uom})` : ""}</label><input id="pr-qty" name="qty" type="number" min="1" step="any" required /></div>
        <div className="field"><label htmlFor="pr-proj">Charge to project</label><select id="pr-proj" name="project_id" defaultValue={defaultProject ?? ""}><option value="">No project (department stock)</option>{projects.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}</select></div>
        <div className="field"><label htmlFor="pr-need">Needed by</label><input id="pr-need" name="needed_by" type="date" /></div>
        <div className="field"><label htmlFor="pr-est">Estimated unit price (₹)</label><input id="pr-est" name="est" type="number" min="0" step="0.01" /></div>
      </div>
      {!part && <div className="field"><label htmlFor="pr-desc">Item description and specification</label><input id="pr-desc" value={desc} onChange={(e) => setDesc(e.target.value)} /></div>}
      <div className="field"><label htmlFor="pr-just">Why is this needed?</label><textarea id="pr-just" name="justification" /></div>
      <Msg m={m} />
      <div className="btn-row"><button className="btn primary" disabled={busy}>{busy ? "Submitting…" : "Submit request"}</button><a className="btn ghost" href="/purchasing">Cancel</a></div>
    </form>);
}
