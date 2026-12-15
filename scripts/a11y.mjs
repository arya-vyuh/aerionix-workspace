// Accessibility audit: axe-core (WCAG 2.0/2.1/2.2 A and AA rules) on key pages, in every theme (palette x light/dark) on desktop and the default palette on mobile.
// Usage: BASE_URL=http://localhost:3200 node scripts/a11y.mjs
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? "playwright");
const axeSrc = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const BASE = process.env.BASE_URL ?? "http://localhost:3200";

async function cookieFor(email) {
  const r = await fetch(`${BASE}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json", origin: BASE }, body: JSON.stringify({ email, password: "demo-pass-2026" }) });
  const c = r.headers.getSetCookie()[0].split(";")[0].split("=");
  return { name: c[0], value: c.slice(1).join("="), url: BASE };
}
const pages = process.argv.slice(2).length ? process.argv.slice(2) : ["/login", "/", "/my-work", "/approvals", "/tasks", "/projects", "/people", "/people/leave", "/people/attendance", "/purchasing", "/purchasing/orders", "/purchasing/stock",
  "/purchasing/vendors", "/crm", "/finance", "/finance/expenses/new", "/documents", "/reports", "/settings", "/settings/roles", "/settings/approvals", "/me", "/more"];
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const admin = await cookieFor("admin@aerionix.demo");
const results = [];
// Every palette in light and dark on desktop, plus the default palette on a phone-sized screen.
const PALETTES = (process.env.PALETTES ?? "aerionix,graphite,midnight,contrast").split(",");
const setTheme = (palette, theme) => fetch(`${BASE}/api/me`, { method: "PATCH", headers: { "content-type": "application/json", origin: BASE, cookie: `${admin.name}=${admin.value}` }, body: JSON.stringify({ palette, theme }) });
const runs = [];
for (const palette of PALETTES) for (const scheme of ["light", "dark"]) runs.push({ palette, scheme, vp: { name: "desktop", width: 1366, height: 900 } });
for (const scheme of ["light", "dark"]) runs.push({ palette: PALETTES[0], scheme, vp: { name: "mobile", width: 390, height: 844 } });
for (const { palette, scheme, vp } of runs) {
  await setTheme(palette, scheme);
  const ctx = await browser.newContext({ viewport: vp, colorScheme: scheme });
  await ctx.addCookies([admin]);
  const page = await ctx.newPage();
  for (const p of pages) {
    if (p === "/login") { if (palette !== PALETTES[0]) continue; await ctx.clearCookies(); } else if ((await ctx.cookies()).length === 0) await ctx.addCookies([admin]);
    await page.goto(BASE + p, { waitUntil: "networkidle" });
    await page.addStyleTag({ content: "*,*::before,*::after{animation:none!important;transition:none!important}" });
    await page.addScriptTag({ content: axeSrc });
    const r = await page.evaluate(async () => await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } }));
    const v = r.violations.map((x) => ({ id: x.id, impact: x.impact, nodes: x.nodes.length, sample: x.nodes[0]?.target?.join(" "), detail: x.nodes[0]?.any?.[0]?.message, help: x.help }));
    results.push({ page: p, palette, scheme, viewport: vp.name, violations: v, passes: r.passes.length });
    console.log(`${palette}/${scheme}/${vp.name} ${p}: ${v.length ? v.map((x) => `${x.id}(${x.impact},${x.nodes}) ${x.sample} :: ${x.detail ?? ""}`).join("; ") : "no violations"}`);
  }
  await ctx.close();
}
await setTheme(null, "system");
await browser.close();
writeFileSync(process.env.OUT ?? "/tmp/a11y.json", JSON.stringify(results, null, 2));
const total = results.reduce((s, r) => s + r.violations.length, 0);
console.log(`\n${results.length} page checks, ${total} violation types found`);
