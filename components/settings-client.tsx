"use client";
import { useRouter } from "next/navigation";
import React, { useId, useState } from "react";
import { apiFetch } from "./client";

type Opt = { value: string; label: string };

function Msg({ m }: { m: { kind: "ok" | "bad"; text: string } | null }) {
  if (!m) return null;
  return <div role={m.kind === "bad" ? "alert" : "status"} className={`alert ${m.kind}`}>{m.text}</div>;
}

/** Edit the steps of an approval policy: threshold, approver type and target. */
export function PolicyEditor({ kind, initial, roles, users }: { kind: string; initial: { name: string; min_amount: number; approver_type: string; approver_role_key: string | null; approver_user_id: string | null }[]; roles: Opt[]; users: Opt[] }) {
  const router = useRouter();
  const uid = useId();
  const [steps, setSteps] = useState(initial.length ? initial : [{ name: "Reporting manager", min_amount: 0, approver_type: "manager", approver_role_key: null, approver_user_id: null }]);
  const [msg, setMsg] = useState<{ kind: "ok" | "bad"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const upd = (i: number, k: string, v: any) => setSteps((s) => s.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  async function save() {
    setBusy(true); setMsg(null);
    try { await apiFetch(`/api/settings/policies/${kind}`, { method: "PUT", body: { steps: steps.map((s) => ({ ...s, min_amount: Number(s.min_amount) || 0 })) } }); setMsg({ kind: "ok", text: "Policy saved. New requests use it; requests already in progress keep their steps." }); router.refresh(); }
    catch (e: any) { setMsg({ kind: "bad", text: e.message }); } finally { setBusy(false); }
  }
  return <div className="form">
    {steps.map((s, i) => <fieldset key={i} className="card" style={{ padding: 12 }}>
      <legend>Step {i + 1}</legend>
      <div className="row">
        <div className="field"><label htmlFor={`${uid}-n${i}`}>Name</label><input id={`${uid}-n${i}`} value={s.name} onChange={(e) => upd(i, "name", e.target.value)} /></div>
        <div className="field"><label htmlFor={`${uid}-a${i}`}>Applies from amount (₹)</label><input id={`${uid}-a${i}`} type="number" min="0" value={s.min_amount} onChange={(e) => upd(i, "min_amount", e.target.value)} /><span className="help">0 means always.</span></div>
        <div className="field"><label htmlFor={`${uid}-t${i}`}>Approver</label>
          <select id={`${uid}-t${i}`} value={s.approver_type} onChange={(e) => upd(i, "approver_type", e.target.value)}>
            <option value="manager">Requester's reporting manager</option><option value="department_head">Head of requester's department</option>
            <option value="project_owner">Project owner</option><option value="role">Anyone with a role</option><option value="user">A specific person</option>
          </select></div>
        {s.approver_type === "role" && <div className="field"><label htmlFor={`${uid}-r${i}`}>Role</label><select id={`${uid}-r${i}`} value={s.approver_role_key ?? ""} onChange={(e) => upd(i, "approver_role_key", e.target.value)}><option value="" disabled>Select…</option>{roles.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</select></div>}
        {s.approver_type === "user" && <div className="field"><label htmlFor={`${uid}-u${i}`}>Person</label><select id={`${uid}-u${i}`} value={s.approver_user_id ?? ""} onChange={(e) => upd(i, "approver_user_id", e.target.value)}><option value="" disabled>Select…</option>{users.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</select></div>}
      </div>
      {steps.length > 1 && <button type="button" className="btn sm ghost" onClick={() => setSteps((x) => x.filter((_, j) => j !== i))}>Remove step {i + 1}</button>}
    </fieldset>)}
    <Msg m={msg} />
    <div className="btn-row">
      {steps.length < 6 && <button type="button" className="btn" onClick={() => setSteps((x) => [...x, { name: "Additional approval", min_amount: 0, approver_type: "role", approver_role_key: "management", approver_user_id: null }])}>Add step</button>}
      <button type="button" className="btn primary" onClick={save} disabled={busy} aria-busy={busy}>{busy ? "Saving…" : "Save policy"}</button>
    </div>
  </div>;
}

/** Toggle the permissions in a role (grouped by module). */
export function RoleEditor({ id, groups, initial, limit, locked }: { id: string; groups: { name: string; perms: { key: string; label: string }[] }[]; initial: string[]; limit: number | null; locked?: boolean }) {
  const router = useRouter();
  const uid = useId();
  const [sel, setSel] = useState(new Set(initial));
  const [lim, setLim] = useState(limit == null ? "" : String(limit));
  const [msg, setMsg] = useState<{ kind: "ok" | "bad"; text: string } | null>(null);
  async function save() {
    setMsg(null);
    try { await apiFetch(`/api/settings/roles/${id}`, { method: "PATCH", body: { ...(locked ? {} : { permissions: [...sel] }), approval_limit: lim === "" ? null : Number(lim) } }); setMsg({ kind: "ok", text: "Role saved. It applies on each person's next page load." }); router.refresh(); }
    catch (e: any) { setMsg({ kind: "bad", text: e.message }); }
  }
  return <div className="form">
    {locked && <p className="muted">Super Admin always has every permission.</p>}
    {groups.map((g) => <fieldset key={g.name} disabled={locked}><legend><strong>{g.name}</strong></legend>
      {g.perms.map((p) => <label key={p.key} style={{ display: "flex", gap: 8, alignItems: "baseline", padding: "3px 0" }}>
        <input type="checkbox" checked={locked || sel.has(p.key)} onChange={(e) => setSel((s) => { const n = new Set(s); e.target.checked ? n.add(p.key) : n.delete(p.key); return n; })} />
        <span>{p.label} <code className="subtle">{p.key}</code></span></label>)}
    </fieldset>)}
    <div className="field"><label htmlFor={`${uid}-lim`}>Approval limit (₹)</label><input id={`${uid}-lim`} type="number" min="0" value={lim} onChange={(e) => setLim(e.target.value)} /><span className="help">Blank means no limit. Used by role-based approval steps.</span></div>
    <Msg m={msg} />
    <div className="btn-row"><button type="button" className="btn primary" onClick={save}>Save role</button></div>
  </div>;
}

/** CSV import with a row-by-row preview; commit only when every row is valid. */
export function CsvImport() {
  const router = useRouter();
  const uid = useId();
  const [csv, setCsv] = useState("");
  const [prev, setPrev] = useState<any | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "bad"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  async function run(commit: boolean) {
    setBusy(true); setMsg(null);
    try {
      const r = await apiFetch("/api/settings/import", { body: { csv, commit } });
      if (commit) { setMsg({ kind: "ok", text: `${r.created} people invited. Invitation emails are queued (or shown as skipped if email isn't configured).` }); setPrev(null); setCsv(""); router.refresh(); }
      else { setPrev(r); setMsg(r.errorCount ? { kind: "bad", text: `${r.errorCount} of ${r.total} rows have errors. Fix them in your file and preview again.` } : { kind: "ok", text: `All ${r.total} rows are valid.` }); }
    } catch (e: any) { setMsg({ kind: "bad", text: e.message }); } finally { setBusy(false); }
  }
  return <div className="form">
    <div className="field"><label htmlFor={`${uid}-file`}>CSV file</label><input id={`${uid}-file`} type="file" accept=".csv,text/csv" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { setCsv(await f.text()); setPrev(null); } }} />
      <span className="help">Columns: name, email, title, department, manager_email, roles (separated by ;), start_date (DD/MM/YYYY).</span></div>
    <div className="field"><label htmlFor={`${uid}-txt`}>Or paste CSV</label><textarea id={`${uid}-txt`} rows={6} value={csv} onChange={(e) => { setCsv(e.target.value); setPrev(null); }} placeholder={"name,email,title,department,manager_email,roles,start_date\nAsha Rao,asha@example.com,Engineer,Engineering,rohan@aerionix.demo,employee,01/01/2027"} /></div>
    <Msg m={msg} />
    {prev && <div className="table-wrap"><table className="t"><caption className="sr-only">Import preview</caption>
      <thead><tr><th>Row</th><th>Name</th><th>Email</th><th>Department</th><th>Manager</th><th>Roles</th><th>Result</th></tr></thead>
      <tbody>{prev.preview.map((p: any) => <tr key={p.row}><td>{p.row}</td><td>{p.name}</td><td>{p.email}</td><td>{p.department ?? "—"}</td><td>{p.manager_email ?? "—"}</td><td>{p.roles.join(", ") || "employee"}</td>
        <td>{p.errors.length ? <span className="badge bad">Error: {p.errors.join("; ")}</span> : <span className="badge ok">Ready</span>}</td></tr>)}</tbody></table></div>}
    <div className="btn-row">
      <button type="button" className="btn" onClick={() => run(false)} disabled={busy || !csv.trim()}>Preview</button>
      <button type="button" className="btn primary" onClick={() => run(true)} disabled={busy || !prev || prev.errorCount > 0}>Import {prev ? prev.total : ""} people</button>
    </div>
  </div>;
}
