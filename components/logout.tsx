"use client";
export function LogoutButton({ className = "btn ghost sm" }: { className?: string }) {
  return <button type="button" className={className} onClick={async () => { await fetch("/api/auth/logout", { method: "POST", headers: { "x-aerionix-client": "1" } }); location.href = "/login"; }}>Sign out</button>;
}
