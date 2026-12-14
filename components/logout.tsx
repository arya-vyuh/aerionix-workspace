"use client";
export function LogoutButton() {
  return <button type="button" className="btn ghost sm" onClick={async () => { await fetch("/api/auth/logout", { method: "POST", headers: { "x-aerionix-client": "1" } }); location.href = "/login"; }}>Sign out</button>;
}
