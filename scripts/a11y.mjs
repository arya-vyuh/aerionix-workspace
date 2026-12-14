// Accessibility audit: axe-core (WCAG 2.0/2.1/2.2 A and AA rules) on key pages, light and dark themes, desktop and mobile.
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
for (const scheme of ["light", "dark"]) for (const vp of [{ name: "desktop", width: 1366, height: 900 }, { name: "mobile", width: 390, height: 844 }]) {
  if (vp.name === "mobile" && scheme === "dark") continue;
  const ctx = await browser.newContext({ viewport: vp, colorScheme: scheme });
  await ctx.addCookies([admin]);
  const page = await ctx.newPage();
  for (const p of pages) {
    if (p === "/login") await ctx.clearCookies(); else if ((await ctx.cookies()).length === 0) await ctx.addCookies([admin]);
    await page.goto(BASE + p, { waitUntil: "networkidle" });
    await page.addScriptTag({ content: axeSrc });
    const r = await page.evaluate(async () => await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } }));
    const v = r.violations.map((x) => ({ id: x.id, impact: x.impact, nodes: x.nodes.length, sample: x.nodes[0]?.target?.join(" ") , help: x.help }));
    results.push({ page: p, scheme, viewport: vp.name, violations: v, passes: r.passes.length });
    console.log(`${scheme}/${vp.name} ${p}: ${v.length ? v.map((x) => `${x.id}(${x.impact},${x.nodes}) ${x.sample}`).join("; ") : "no violations"}`);
  }
  await ctx.close();
}
await browser.close();
writeFileSync(process.env.OUT ?? "/tmp/a11y.json", JSON.stringify(results, null, 2));
const total = results.reduce((s, r) => s + r.violations.length, 0);
console.log(`\n${results.length} page checks, ${total} violation types found`);
