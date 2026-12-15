"use client";
import { useRouter } from "next/navigation";
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";

// ---------------- fetch helper ----------------
export async function apiFetch(url: string, opts: { method?: string; body?: unknown; idem?: string } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json", "x-aerionix-client": "1" };
  if (opts.idem) headers["idempotency-key"] = opts.idem;
  const res = await fetch(url, { method: opts.method ?? "POST", headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
  let data: any = {};
  try { data = await res.json(); } catch {}
  if (!res.ok) { const e: any = new Error(data.error ?? `Request failed (${res.status})`); e.fields = data.fields; e.status = res.status; throw e; }
  return data;
}
const newKey = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`);

// ---------------- Form ----------------
export type FieldDef = {
  name: string; label: string; type?: "text" | "email" | "number" | "date" | "datetime-local" | "time" | "select" | "textarea" | "checkbox" | "tags" | "password" | "hidden" | "color";
  options?: { value: string; label: string }[]; required?: boolean; help?: string; placeholder?: string; step?: string; min?: string; full?: boolean; autoComplete?: string;
};

export function Form(props: {
  fields: (FieldDef | FieldDef[])[]; action: string; method?: string; submitLabel?: string; initial?: Record<string, any>;
  redirect?: string; idempotent?: boolean; successMessage?: string; resultField?: string; resultLabel?: string; extra?: Record<string, any>; cancelHref?: string; resetOnSuccess?: boolean;
}) {
  const router = useRouter();
  const [values, setValues] = useState<Record<string, any>>(() => ({ ...(props.initial ?? {}) }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ kind: "ok" | "bad"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const key = useRef(newKey());
  const uid = useId();
  const set = (n: string, v: any) => setValues((s) => ({ ...s, [n]: v }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setMsg(null); setErrors({});
    try {
      const payload: Record<string, any> = { ...(props.extra ?? {}) };
      const flat = props.fields.flat();
      for (const f of flat) {
        let v = values[f.name];
        if (f.type === "number") v = v === "" || v == null ? null : Number(v);
        if (f.type === "tags") v = typeof v === "string" ? v.split(",").map((x: string) => x.trim()).filter(Boolean) : v ?? [];
        if (f.type === "checkbox") v = !!v;
        if (v === "" ) v = null;
        payload[f.name] = v;
      }
      const data = await apiFetch(props.action, { method: props.method ?? "POST", body: payload, idem: props.idempotent ? key.current : undefined });
      const extraText = props.resultField && data[props.resultField] ? ` ${props.resultLabel ?? props.resultField}: ${data[props.resultField]}` : "";
      setMsg({ kind: "ok", text: (props.successMessage ?? (data.replayed ? "Already saved earlier — nothing duplicated." : "Saved.")) + extraText });
      key.current = newKey();
      if (props.resetOnSuccess) setValues({ ...(props.initial ?? {}) });
      if (props.redirect) router.push(props.redirect.replace("{id}", data.id ?? ""));
      else router.refresh();
    } catch (err: any) {
      setErrors(err.fields ?? {});
      setMsg({ kind: "bad", text: err.message });
    } finally { setBusy(false); }
  }

  const renderField = (f: FieldDef) => {
    const id = `${uid}-${f.name}`;
    const err = errors[f.name];
    const common = { id, name: f.name, required: f.required, "aria-invalid": err ? true : undefined, "aria-describedby": err ? `${id}-err` : f.help ? `${id}-help` : undefined } as const;
    const val = values[f.name] ?? (f.type === "checkbox" ? false : "");
    if (f.type === "hidden") return null;
    let input: React.ReactNode;
    if (f.type === "select") input = (
      <select {...common} value={val} onChange={(e) => set(f.name, e.target.value)}>
        {!f.required && <option value="">—</option>}
        {f.required && !val && <option value="" disabled>Select…</option>}
        {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>);
    else if (f.type === "textarea") input = <textarea {...common} value={val} placeholder={f.placeholder} onChange={(e) => set(f.name, e.target.value)} />;
    else if (f.type === "checkbox") input = <input {...common} type="checkbox" checked={!!val} onChange={(e) => set(f.name, e.target.checked)} />;
    else input = <input {...common} type={f.type === "tags" ? "text" : f.type ?? "text"} value={Array.isArray(val) ? val.join(", ") : val} step={f.step} min={f.min}
      placeholder={f.placeholder ?? (f.type === "tags" ? "Comma separated" : undefined)} autoComplete={f.autoComplete} onChange={(e) => set(f.name, e.target.value)} />;
    return (
      <div className="field" key={f.name} style={f.full ? { gridColumn: "1 / -1" } : undefined}>
        <label htmlFor={id}>{f.label}{f.required && <span aria-hidden="true"> *</span>}</label>
        {input}
        {f.help && <span className="help" id={`${id}-help`}>{f.help}</span>}
        {err && <span className="err" id={`${id}-err`}>{err}</span>}
      </div>);
  };

  return (
    <form className="form" onSubmit={submit} noValidate>
      {props.fields.map((f, i) => Array.isArray(f) ? <div className="row" key={i}>{f.map(renderField)}</div> : renderField(f))}
      {msg && <div role={msg.kind === "bad" ? "alert" : "status"} className={`alert ${msg.kind}`}>{msg.text}</div>}
      <div className="btn-row">
        <button className="btn primary" type="submit" disabled={busy} aria-busy={busy}>{busy ? "Saving…" : props.submitLabel ?? "Save"}</button>
        {props.cancelHref && <a className="btn ghost" href={props.cancelHref}>Cancel</a>}
      </div>
    </form>);
}

// ---------------- ActionButton ----------------
/** Button that POSTs to an API; optional inline confirmation or a required reason. No browser dialogs. */
export function ActionButton(props: {
  url: string; method?: string; body?: Record<string, any>; label: string; variant?: "primary" | "danger" | "ghost" | "";
  confirm?: string; reasonLabel?: string; reasonRequired?: boolean; idempotent?: boolean; redirect?: string; small?: boolean; done?: string;
}) {
  const router = useRouter();
  const [stage, setStage] = useState<"idle" | "confirm" | "busy">("idle");
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "bad"; text: string } | null>(null);
  const key = useRef(newKey());
  const id = useId();
  const needsStep = !!props.confirm || !!props.reasonLabel;

  async function run() {
    setStage("busy"); setMsg(null);
    try {
      const data = await apiFetch(props.url, { method: props.method ?? "POST", body: { ...(props.body ?? {}), ...(props.reasonLabel ? { comment: reason } : {}) }, idem: props.idempotent ? key.current : undefined });
      setMsg({ kind: "ok", text: data.replayed ? "Already done — nothing duplicated." : props.done ?? "Done." });
      setStage("idle"); setReason("");
      if (props.redirect) router.push(props.redirect.replace("{id}", data.id ?? "")); else router.refresh();
    } catch (e: any) { setMsg({ kind: "bad", text: e.message }); setStage(needsStep ? "confirm" : "idle"); }
  }
  const cls = `btn ${props.variant ?? ""} ${props.small ? "sm" : ""}`;
  return (
    <span style={{ display: "inline-flex", flexDirection: "column", gap: 6 }}>
      {stage !== "confirm" && <button type="button" className={cls} disabled={stage === "busy"} onClick={() => (needsStep ? setStage("confirm") : run())}>{stage === "busy" ? "Working…" : props.label}</button>}
      {stage === "confirm" && (
        <span className="card" style={{ padding: 10, display: "grid", gap: 8, minWidth: 260 }}>
          {props.confirm && <span>{props.confirm}</span>}
          {props.reasonLabel && <span className="field"><label htmlFor={id}>{props.reasonLabel}</label><textarea id={id} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus /></span>}
          <span className="btn-row">
            <button type="button" className={`btn sm ${props.variant === "danger" ? "danger" : "primary"}`} disabled={props.reasonRequired && !reason.trim()} onClick={run}>{props.label}</button>
            <button type="button" className="btn sm ghost" onClick={() => setStage("idle")}>Cancel</button>
          </span>
        </span>)}
      {msg && <span role={msg.kind === "bad" ? "alert" : "status"} className={`subtle`} style={{ color: msg.kind === "bad" ? "var(--bad)" : "var(--ok)" }}>{msg.text}</span>}
    </span>);
}

// ---------------- Theme ----------------
export const PALETTES = [
  { key: "aerionix", name: "Aerionix", note: "Black, ivory and gold", swatch: ["#0b0a08", "#c99a52", "#f6f3ee"] },
  { key: "graphite", name: "Graphite", note: "Neutral with your brand colour", swatch: ["#17171c", "#4f46e5", "#fbfbfc"] },
  { key: "midnight", name: "Midnight", note: "Deep blue and cyan", swatch: ["#0a1424", "#38bdf8", "#f3f6fb"] },
  { key: "contrast", name: "High contrast", note: "Maximum legibility", swatch: ["#000000", "#ffd400", "#ffffff"] },
] as const;

function applyTheme(mode: string, palette: string) {
  const t = mode === "system" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : mode;
  document.documentElement.dataset.theme = t;
  document.documentElement.dataset.palette = palette;
}

/** Theme picker: choose a colour theme and light, dark or system mode. Saved to the person's profile. */
export function ThemePicker({ mode: m0, palette: p0, companyDefault, inline }: { mode: string; palette: string | null; companyDefault: string; inline?: boolean }) {
  const [mode, setMode] = useState(m0);
  const [palette, setPalette] = useState<string | null>(p0);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const uid = useId();
  const router = useRouter();
  const effective = palette ?? companyDefault;
  useEffect(() => { applyTheme(mode, effective); }, [mode, effective]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", key); };
  }, [open]);
  const save = (body: Record<string, unknown>) => apiFetch("/api/me", { method: "PATCH", body }).then(() => { if (inline) router.refresh(); }).catch(() => {});
  const panel = (
    <div className="theme-panel">
      <fieldset><legend>Theme</legend>
        <div className="theme-grid">{PALETTES.map((p) => (
          <label key={p.key} className="theme-opt">
            <input type="radio" name={`${uid}-pal`} checked={effective === p.key} onChange={() => { setPalette(p.key); save({ palette: p.key }); }} />
            <span className="swatch" aria-hidden="true">{p.swatch.map((c) => <i key={c} style={{ background: c }} />)}</span>
            <span><strong>{p.name}</strong>{companyDefault === p.key && <span className="subtle"> · company default</span>}<br /><span className="subtle">{p.note}</span></span>
          </label>))}</div>
      </fieldset>
      <fieldset><legend>Mode</legend>
        <div className="seg">{[["light", "Light"], ["dark", "Dark"], ["system", "Match device"]].map(([v, l]) => (
          <label key={v}><input type="radio" name={`${uid}-mode`} checked={mode === v} onChange={() => { setMode(v); save({ theme: v }); }} /><span>{l}</span></label>))}</div>
      </fieldset>
      {palette && palette !== companyDefault && <button type="button" className="btn sm ghost" onClick={() => { setPalette(null); save({ palette: null }); }}>Use company default</button>}
    </div>);
  if (inline) return panel;
  return (
    <div className="theme-wrap" ref={wrap}>
      <button type="button" className="btn ghost sm" aria-expanded={open} aria-haspopup="dialog" aria-controls={`${uid}-pop`} onClick={() => setOpen((o) => !o)}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path d="M12 3.5v17a8.5 8.5 0 0 0 0-17z" fill="currentColor" /></svg> <span className="hide-mobile">Theme</span><span className="sr-only">Choose theme</span></button>
      {open && <div id={`${uid}-pop`} role="dialog" aria-label="Choose theme" className="theme-pop">{panel}</div>}
    </div>);
}

// ---------------- Command palette: global search + quick actions ----------------
export function CommandPalette({ actions }: { actions: { label: string; href: string }[] }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [qv, setQ] = useState("");
  const [results, setResults] = useState<{ type: string; title: string; subtitle?: string; href: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [sel, setSel] = useState(0);
  const router = useRouter();
  const open = useCallback(() => { ref.current?.showModal(); setQ(""); setResults([]); setSel(0); }, []);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); open(); } };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, [open]);
  useEffect(() => {
    if (qv.trim().length < 2) { setResults([]); return; }
    const t = setTimeout(async () => {
      setLoading(true);
      try { const r = await fetch(`/api/search?q=${encodeURIComponent(qv)}`); const d = await r.json(); setResults(d.results ?? []); } finally { setLoading(false); }
    }, 180);
    return () => clearTimeout(t);
  }, [qv]);
  const acts = actions.filter((a) => a.label.toLowerCase().includes(qv.toLowerCase()));
  const items: { title: string; subtitle?: string; href: string; group: string }[] = [...results.map((r) => ({ title: r.title, subtitle: r.subtitle, href: r.href, group: r.type })), ...acts.map((a) => ({ title: a.label, href: a.href, group: "Quick actions" }))];
  const go = (href: string) => { ref.current?.close(); router.push(href); };
  return (<>
    <button type="button" className="btn cmd-trigger" onClick={open} aria-keyshortcuts="Control+K Meta+K" style={{ justifyContent: "space-between", color: "var(--text-3)" }}>
      <span>Search or jump to…</span><span className="mono hide-mobile">Ctrl K</span></button>
    <dialog ref={ref} className="cmd" aria-label="Search and quick actions" onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}>
      <input autoFocus placeholder="Search projects, people, POs, parts, customers…" value={qv} role="combobox" aria-expanded="true" aria-controls="cmd-list"
        aria-activedescendant={items[sel] ? `cmd-${sel}` : undefined}
        onChange={(e) => { setQ(e.target.value); setSel(0); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, items.length - 1)); }
          if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
          if (e.key === "Enter" && items[sel]) go(items[sel].href);
        }} />
      <ul id="cmd-list" role="listbox">
        {loading && <li className="group">Searching…</li>}
        {!loading && qv.length >= 2 && !results.length && <li className="group">No matching records you can access</li>}
        {items.map((it, i) => (<React.Fragment key={i}>
          {(i === 0 || items[i - 1].group !== it.group) && <li className="group" role="presentation">{it.group}</li>}
          <li id={`cmd-${i}`} role="option" aria-selected={i === sel}><a href={it.href} onClick={(e) => { e.preventDefault(); go(it.href); }}>
            <span>{it.title}</span>{it.subtitle && <span className="subtle">{it.subtitle}</span>}</a></li>
        </React.Fragment>))}
      </ul>
    </dialog>
  </>);
}

// ---------------- Notifications (polling; real-time fallback) ----------------
export function NotificationBell({ initialCount }: { initialCount: number }) {
  const [count, setCount] = useState(initialCount);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<any[]>([]);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let es: EventSource | null = null;
    try {
      es = new EventSource("/api/notifications/stream");
      es.onmessage = (e) => { try { setCount(JSON.parse(e.data).unread); } catch {} };
    } catch {}
    return () => es?.close();
  }, []);
  useEffect(() => {
    if (!open) return;
    fetch("/api/notifications").then((r) => r.json()).then((d) => setItems(d.notifications ?? []));
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("click", close); return () => document.removeEventListener("click", close);
  }, [open]);
  return (
    <div className="menu" ref={ref}>
      <button type="button" className="btn ghost" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(!open)} aria-label={`Notifications, ${count} unread`}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9a6 6 0 1 1 12 0c0 5 2 6 2 7H4c0-1 2-2 2-7Z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg> {count > 0 && <span className="badge bad plain">{count}</span>}</button>
      {open && (
        <div role="menu" style={{ width: 360, maxHeight: 440, overflow: "auto" }}>
          <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 10px" }}>
            <strong>Notifications</strong>
            <button className="btn sm ghost" onClick={async () => { await apiFetch("/api/notifications", { body: { all: true } }); setCount(0); setItems((x) => x.map((i) => ({ ...i, read_at: new Date().toISOString() }))); }}>Mark all read</button>
          </div>
          {!items.length && <p className="subtle" style={{ padding: 10 }}>You're all caught up.</p>}
          {items.map((n) => (
            <a key={n.id} role="menuitem" href={n.link ?? "#"} onClick={() => apiFetch("/api/notifications", { body: { id: n.id } }).catch(() => {})}
               style={{ fontWeight: n.read_at ? 400 : 600 }}>
              {n.title}<br /><span className="subtle">{n.body ? n.body + " · " : ""}{new Date(n.created_at).toLocaleString("en-GB", { timeZone: "Asia/Kolkata", dateStyle: "short", timeStyle: "short" })}</span>
            </a>))}
        </div>)}
    </div>);
}

// ---------------- Status menu (keyboard accessible) ----------------
export function StatusMenu({ taskId, status, options }: { taskId: string; status: string; options: { value: string; label: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [cur, setCur] = useState(status);
  const [err, setErr] = useState<string | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) (list.current?.querySelector('[role="menuitemradio"]') as HTMLElement)?.focus(); }, [open]);
  async function pick(v: string) {
    setOpen(false); btn.current?.focus();
    if (v === cur) return;
    const prev = cur; setCur(v); setErr(null);
    try { await apiFetch(`/api/tasks/${taskId}`, { method: "PATCH", body: { status: v } }); router.refresh(); }
    catch (e: any) { setCur(prev); setErr(e.message); }
  }
  const lab = options.find((o) => o.value === cur)?.label ?? cur;
  return (
    <span className="menu">
      <button ref={btn} type="button" className="btn sm" aria-haspopup="menu" aria-expanded={open} aria-label={`Status: ${lab}. Change status`}
        onClick={() => setOpen(!open)} onKeyDown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); } }}>
        <StatusDot s={cur} /> {lab} ▾</button>
      {open && (
        <div role="menu" ref={list} onKeyDown={(e) => {
          const items = Array.from(list.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? []);
          const i = items.indexOf(document.activeElement as HTMLElement);
          if (e.key === "ArrowDown") { e.preventDefault(); items[(i + 1) % items.length]?.focus(); }
          if (e.key === "ArrowUp") { e.preventDefault(); items[(i - 1 + items.length) % items.length]?.focus(); }
          if (e.key === "Escape") { setOpen(false); btn.current?.focus(); }
          if (e.key === "Tab") setOpen(false);
        }}>
          {options.map((o) => <button key={o.value} role="menuitemradio" aria-checked={o.value === cur} onClick={() => pick(o.value)}>{o.value === cur ? "✓ " : ""}{o.label}</button>)}
        </div>)}
      {err && <span role="alert" className="subtle" style={{ color: "var(--bad)" }}>{err}</span>}
    </span>);
}
export function StatusDot({ s }: { s: string }) {
  const m: Record<string, string> = { todo: "○", in_progress: "◐", blocked: "⊘", done: "●" };
  return <span aria-hidden="true">{m[s] ?? "•"}</span>;
}

// ---------------- Task board with drag-and-drop ----------------
export type BoardTask = { id: string; title: string; status: string; priority: string; assignee_name?: string | null; due_date?: string | null; blocker?: string | null; project_code?: string | null; overdue?: boolean };
export function TaskBoard({ tasks, columns }: { tasks: BoardTask[]; columns: { value: string; label: string }[] }) {
  const router = useRouter();
  const [items, setItems] = useState(tasks);
  const [over, setOver] = useState<string | null>(null);
  const [live, setLive] = useState("");
  useEffect(() => setItems(tasks), [tasks]);
  async function move(id: string, status: string) {
    const prev = items;
    setItems((x) => x.map((t) => (t.id === id ? { ...t, status } : t)));
    try { await apiFetch(`/api/tasks/${id}`, { method: "PATCH", body: { status } }); setLive(`Moved to ${columns.find((c) => c.value === status)?.label}`); router.refresh(); }
    catch (e: any) { setItems(prev); setLive(e.message); }
  }
  return (<>
    <div aria-live="polite" className="sr-only">{live}</div>
    <div className="board">
      {columns.map((c) => {
        const col = items.filter((t) => t.status === c.value);
        return (
          <section key={c.value} className={`col ${over === c.value ? "drop" : ""}`} aria-label={`${c.label}, ${col.length} tasks`}
            onDragOver={(e) => { e.preventDefault(); setOver(c.value); }} onDragLeave={() => setOver(null)}
            onDrop={(e) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData("text/plain"); if (id) move(id, c.value); }}>
            <div className="col-head"><span>{c.label}</span><span>{col.length}</span></div>
            {col.map((t) => (
              <article key={t.id} className="tcard" draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", t.id)}>
                <a className="title" href={`/tasks/${t.id}`}>{t.title}</a>
                <div className="btn-row" style={{ justifyContent: "space-between" }}>
                  <span className="subtle">{t.project_code ? `${t.project_code} · ` : ""}{t.assignee_name ?? "Unassigned"}{t.due_date ? ` · due ${t.due_date.split("-").reverse().join("/")}` : ""}{t.overdue ? " · overdue" : ""}</span>
                  <PriorityBadge p={t.priority} />
                </div>
                {t.blocker && <div className="subtle" style={{ color: "var(--bad)" }}>Blocked: {t.blocker}</div>}
                <div style={{ marginTop: 6 }}><StatusMenu taskId={t.id} status={t.status} options={columns} /></div>
              </article>))}
          </section>);
      })}
    </div>
  </>);
}
export function PriorityBadge({ p }: { p: string }) {
  const cls = p === "urgent" ? "bad" : p === "high" ? "warn" : p === "low" ? "" : "info";
  return <span className={`badge ${cls}`}>{p[0].toUpperCase() + p.slice(1)}</span>;
}

// ---------------- Pins ----------------
export function PinButton({ path, label, pinned }: { path: string; label: string; pinned: boolean }) {
  const router = useRouter();
  const [p, setP] = useState(pinned);
  return <button type="button" className="btn ghost sm" aria-pressed={p} onClick={async () => {
    await apiFetch("/api/me/pins", { method: p ? "DELETE" : "POST", body: { path, label } }); setP(!p); router.refresh();
  }}>{p ? "★ Pinned" : "☆ Pin"}</button>;
}

// ---------------- Check-in widget ----------------
export function CheckIn({ state, locationMode }: { state: { open: boolean; onBreak: boolean; since?: string | null }; locationMode: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: string; text: string } | null>(null);
  const [shareLoc, setShareLoc] = useState(locationMode === "required");
  async function getLoc(): Promise<any> {
    if (!shareLoc || !navigator.geolocation) return null;
    return new Promise((res) => navigator.geolocation.getCurrentPosition((p) => res({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }), () => res(null), { timeout: 8000 }));
  }
  async function act(action: string) {
    setBusy(true); setMsg(null);
    try {
      const location = action === "check_in" || action === "check_out" ? await getLoc() : null;
      if (locationMode === "required" && (action === "check_in" || action === "check_out") && !location) throw new Error("Location is required by your company. Allow location access and try again.");
      const d = await apiFetch("/api/attendance", { body: { action, location }, idem: newKey() });
      setMsg({ kind: "ok", text: d.message }); router.refresh();
    } catch (e: any) { setMsg({ kind: "bad", text: e.message }); } finally { setBusy(false); }
  }
  return (
    <div className="stack">
      <div className="btn-row">
        {!state.open && <button className="btn primary" disabled={busy} onClick={() => act("check_in")}>Check in</button>}
        {state.open && !state.onBreak && <button className="btn primary" disabled={busy} onClick={() => act("check_out")}>Check out</button>}
        {state.open && !state.onBreak && <button className="btn" disabled={busy} onClick={() => act("break_start")}>Start break</button>}
        {state.open && state.onBreak && <button className="btn primary" disabled={busy} onClick={() => act("break_end")}>End break</button>}
      </div>
      {locationMode === "optional" && <label className="subtle" style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={shareLoc} onChange={(e) => setShareLoc(e.target.checked)} /> Share my location with this check-in</label>}
      {locationMode === "required" && <p className="subtle">Your company records location at check-in and check-out.</p>}
      {msg && <div role={msg.kind === "bad" ? "alert" : "status"} className={`alert ${msg.kind}`}>{msg.text}</div>}
    </div>);
}

// ---------------- Saved filters ----------------
export function SavedFilters({ resource, filters, current }: { resource: string; filters: { id: string; name: string; query: string }[]; current: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [adding, setAdding] = useState(false);
  return (
    <div className="toolbar" role="group" aria-label="Saved filters">
      {filters.map((f) => (
        <span key={f.id} style={{ display: "inline-flex", gap: 2 }}>
          <a className="chip" href={`?${f.query}`} aria-current={f.query === current ? "true" : undefined}>{f.name}</a>
          <button className="btn ghost sm" aria-label={`Delete saved filter ${f.name}`} onClick={async () => { await apiFetch(`/api/saved-filters?id=${f.id}`, { method: "DELETE" }); router.refresh(); }}>×</button>
        </span>))}
      {current && !adding && <button className="btn ghost sm" onClick={() => setAdding(true)}>Save this filter</button>}
      {adding && <form onSubmit={async (e) => { e.preventDefault(); await apiFetch("/api/saved-filters", { body: { resource, name, query: current } }); setAdding(false); setName(""); router.refresh(); }} className="btn-row">
        <label className="sr-only" htmlFor="sf-name">Filter name</label>
        <input id="sf-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Filter name" required style={{ width: 160 }} />
        <button className="btn sm primary">Save</button></form>}
    </div>);
}

/** Auto-submitting GET filter form (search + selects). */
export function FilterBar({ fields, values }: { fields: { name: string; label: string; options?: { value: string; label: string }[] }[]; values: Record<string, string> }) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const submit = () => { const fd = new FormData(formRef.current!); const p = new URLSearchParams(); fd.forEach((v, k) => { if (v) p.set(k, String(v)); }); router.push(`?${p.toString()}`); };
  return (
    <form ref={formRef} className="toolbar" role="search" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      {fields.map((f) => f.options ? (
        <span key={f.name}><label className="sr-only" htmlFor={`f-${f.name}`}>{f.label}</label>
          <select id={`f-${f.name}`} name={f.name} defaultValue={values[f.name] ?? ""} onChange={submit} style={{ width: "auto" }}>
            <option value="">{f.label}: all</option>{f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></span>
      ) : (
        <span key={f.name}><label className="sr-only" htmlFor={`f-${f.name}`}>{f.label}</label>
          <input id={`f-${f.name}`} name={f.name} className="search-input" type="search" placeholder={f.label} defaultValue={values[f.name] ?? ""} /></span>))}
      <button className="btn sm" type="submit">Apply</button>
    </form>);
}

export function useOnce<T>(fn: () => T) { return useMemo(fn, []); }
