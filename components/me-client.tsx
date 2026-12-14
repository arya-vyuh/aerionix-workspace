"use client";
import { useRouter } from "next/navigation";
import React, { useId, useState } from "react";
import QRCode from "qrcode";
import { apiFetch } from "./client";

/** Enrol or remove a TOTP authenticator. The secret is generated and stored (encrypted) on the server. */
export function MfaSetup({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const uid = useId();
  const [stage, setStage] = useState<"idle" | "enrol" | "disable">("idle");
  const [secret, setSecret] = useState<{ secret: string; otpauth: string; qr: string } | null>(null);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "bad"; text: string } | null>(null);
  async function start() {
    setMsg(null);
    try { const r = await apiFetch("/api/auth/mfa/setup", { method: "GET" }); setSecret({ ...r, qr: await QRCode.toDataURL(r.otpauth, { margin: 1, width: 180 }) }); setStage("enrol"); }
    catch (e: any) { setMsg({ kind: "bad", text: e.message }); }
  }
  async function confirm() {
    setMsg(null);
    try {
      await apiFetch("/api/auth/mfa/setup", { method: stage === "enrol" ? "POST" : "DELETE", body: { code } });
      setMsg({ kind: "ok", text: stage === "enrol" ? "Two-step sign-in is on. You'll be asked for a code at each sign-in." : "Two-step sign-in is off." });
      setStage("idle"); setCode(""); setSecret(null); router.refresh();
    } catch (e: any) { setMsg({ kind: "bad", text: e.message }); }
  }
  return <div className="form">
    {stage === "idle" && (enabled
      ? <div className="btn-row"><button type="button" className="btn" onClick={() => setStage("disable")}>Turn off two-step sign-in</button></div>
      : <div className="btn-row"><button type="button" className="btn primary" onClick={start}>Set up authenticator app</button></div>)}
    {stage === "enrol" && secret && <>
      <p>Scan this code with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password and others), then enter the 6-digit code it shows.</p>
      <img src={secret.qr} alt="QR code for your authenticator app" width={180} height={180} style={{ background: "#fff", padding: 6, borderRadius: 8 }} />
      <p className="subtle">Can't scan? Enter this key manually: <code style={{ wordBreak: "break-all" }}>{secret.secret}</code></p>
    </>}
    {stage !== "idle" && <>
      <div className="field"><label htmlFor={`${uid}-c`}>6-digit code</label><input id={`${uid}-c`} inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} /></div>
      <div className="btn-row"><button type="button" className="btn primary" onClick={confirm} disabled={code.length !== 6}>{stage === "enrol" ? "Turn on" : "Turn off"}</button><button type="button" className="btn ghost" onClick={() => { setStage("idle"); setCode(""); }}>Cancel</button></div>
    </>}
    {msg && <div role={msg.kind === "bad" ? "alert" : "status"} className={`alert ${msg.kind}`}>{msg.text}</div>}
  </div>;
}

export function RevokeSession({ id, all }: { id?: string; all?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return <button type="button" className="btn sm" disabled={busy} onClick={async () => { setBusy(true); try { await apiFetch(`/api/auth/sessions${id ? `?id=${id}` : "?all=1"}`, { method: "DELETE" }); router.refresh(); } finally { setBusy(false); } }}>
    {all ? "Sign out all other sessions" : "Sign out"}</button>;
}
