"use client";
import { useRouter } from "next/navigation";
import React, { useId, useState } from "react";

/** Multipart upload (new document or new version). Uses the same CSRF header as other client calls. */
export function UploadForm(props: {
  action: string; folders?: { value: string; label: string }[]; hidden?: Record<string, string>; versionMode?: boolean; redirect?: boolean; storageNote?: string | null;
}) {
  const router = useRouter();
  const uid = useId();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "bad"; text: string } | null>(null);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const fd = new FormData(e.currentTarget);
    for (const [k, v] of Object.entries(props.hidden ?? {})) fd.set(k, v);
    setBusy(true); setMsg(null);
    try {
      const res = await fetch(props.action, { method: "POST", body: fd, headers: { "x-aerionix-client": "1" } });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `Upload failed (${res.status})`);
      setMsg({ kind: "ok", text: props.versionMode ? `Version ${data.version} uploaded.` : "Uploaded." });
      (e.target as HTMLFormElement).reset();
      if (props.redirect && data.id) router.push(`/documents/${data.id}`); else router.refresh();
    } catch (err: any) { setMsg({ kind: "bad", text: err.message }); } finally { setBusy(false); }
  }
  if (props.storageNote) return <div className="alert bad" role="alert">{props.storageNote}</div>;
  return (
    <form className="form" onSubmit={submit}>
      <div className="row">
        <div className="field"><label htmlFor={`${uid}-f`}>File <span aria-hidden="true">*</span></label><input id={`${uid}-f`} name="file" type="file" required /><span className="help">Up to 25 MB. Stored encrypted; downloads are checked against your access every time.</span></div>
        {!props.versionMode && props.folders && <div className="field"><label htmlFor={`${uid}-d`}>Folder <span aria-hidden="true">*</span></label>
          <select id={`${uid}-d`} name="folder_id" required defaultValue="">{<option value="" disabled>Select…</option>}{props.folders.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}</select></div>}
      </div>
      {!props.versionMode && <div className="row">
        <div className="field"><label htmlFor={`${uid}-t`}>Title</label><input id={`${uid}-t`} name="title" placeholder="Defaults to the file name" /></div>
        <div className="field"><label htmlFor={`${uid}-s`}>Description</label><input id={`${uid}-s`} name="description" /></div>
      </div>}
      {props.versionMode && <div className="field"><label htmlFor={`${uid}-n`}>What changed</label><input id={`${uid}-n`} name="note" /></div>}
      {msg && <div role={msg.kind === "bad" ? "alert" : "status"} className={`alert ${msg.kind}`}>{msg.text}</div>}
      <div className="btn-row"><button className="btn primary" type="submit" disabled={busy} aria-busy={busy}>{busy ? "Uploading…" : props.versionMode ? "Upload new version" : "Upload"}</button></div>
    </form>);
}
