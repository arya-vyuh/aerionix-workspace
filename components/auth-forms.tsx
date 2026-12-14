"use client";
import { useState } from "react";
import { apiFetch } from "./client";

function AuthShell({ title, children }: { title: string; children: React.ReactNode }) {
  return <main id="main" style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 16 }}>
    <div className="card" style={{ width: "min(420px, 100%)", padding: 28 }}>
      <div className="brand" style={{ padding: 0, marginBottom: 16 }}><span className="brand-mark" aria-hidden="true">A</span><span>Aerionix Workspace</span></div>
      <h1 style={{ fontSize: 20, marginBottom: 16 }}>{title}</h1>{children}</div></main>;
}

function useSubmit(fn: (fd: FormData) => Promise<void>) {
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await fn(new FormData(e.currentTarget)); } catch (x: any) { setErr(x.message); setBusy(false); }
  };
  return { err, busy, onSubmit };
}

export function LoginForm({ demo }: { demo: { email: string; role: string }[] }) {
  const s = useSubmit(async (fd) => {
    const r = await apiFetch("/api/auth/login", { body: { email: fd.get("email"), password: fd.get("password") } });
    location.href = r.mfaRequired ? "/mfa" : (new URLSearchParams(location.search).get("next") ?? "/");
  });
  return <AuthShell title="Sign in">
    <form className="form" onSubmit={s.onSubmit}>
      <div className="field"><label htmlFor="email">Work email</label><input id="email" name="email" type="email" autoComplete="username" required /></div>
      <div className="field"><label htmlFor="password">Password</label><input id="password" name="password" type="password" autoComplete="current-password" required /></div>
      {s.err && <div className="alert bad" role="alert">{s.err}</div>}
      <button className="btn primary" disabled={s.busy}>{s.busy ? "Signing in…" : "Sign in"}</button>
    </form>
    {demo.length > 0 && <details style={{ marginTop: 16 }}><summary className="subtle">Demo accounts (fictional data, password: demo-pass-2026)</summary>
      <ul className="subtle">{demo.map((d) => <li key={d.email}><span className="mono">{d.email}</span> · {d.role}</li>)}</ul></details>}
    <p className="subtle" style={{ marginTop: 12 }}>Setting up a new company? <a className="link" href="/signup">Create a workspace</a></p>
  </AuthShell>;
}

export function MfaForm() {
  const s = useSubmit(async (fd) => { await apiFetch("/api/auth/mfa", { body: { code: fd.get("code") } }); location.href = "/"; });
  return <AuthShell title="Two-step verification">
    <form className="form" onSubmit={s.onSubmit}>
      <div className="field"><label htmlFor="code">6-digit code from your authenticator app</label><input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" required /></div>
      {s.err && <div className="alert bad" role="alert">{s.err}</div>}
      <button className="btn primary" disabled={s.busy}>Verify</button>
    </form></AuthShell>;
}

export function SignupForm() {
  const s = useSubmit(async (fd) => {
    await apiFetch("/api/auth/signup", { body: Object.fromEntries(fd.entries()) }); location.href = "/setup";
  });
  return <AuthShell title="Create your company workspace">
    <form className="form" onSubmit={s.onSubmit}>
      <div className="field"><label htmlFor="brandName">Workspace name (brand)</label><input id="brandName" name="brandName" defaultValue="Aerionix" required /></div>
      <div className="field"><label htmlFor="legalName">Legal entity on documents</label><input id="legalName" name="legalName" defaultValue="Redinium Technologies Private Limited" required /></div>
      <div className="field"><label htmlFor="name">Your name</label><input id="name" name="name" autoComplete="name" required /></div>
      <div className="field"><label htmlFor="semail">Your work email</label><input id="semail" name="email" type="email" autoComplete="username" required /></div>
      <div className="field"><label htmlFor="spw">Password</label><input id="spw" name="password" type="password" autoComplete="new-password" minLength={10} required /><span className="help">At least 10 characters.</span></div>
      {s.err && <div className="alert bad" role="alert">{s.err}</div>}
      <button className="btn primary" disabled={s.busy}>Create workspace</button>
    </form></AuthShell>;
}

export function InviteForm({ token, name }: { token: string; name: string }) {
  const s = useSubmit(async (fd) => { await apiFetch("/api/auth/accept-invite", { body: { token, password: fd.get("password") } }); location.href = "/"; });
  return <AuthShell title={`Welcome, ${name}`}>
    <form className="form" onSubmit={s.onSubmit}>
      <div className="field"><label htmlFor="ipw">Choose a password</label><input id="ipw" name="password" type="password" autoComplete="new-password" minLength={10} required /></div>
      {s.err && <div className="alert bad" role="alert">{s.err}</div>}
      <button className="btn primary" disabled={s.busy}>Join workspace</button>
    </form></AuthShell>;
}
