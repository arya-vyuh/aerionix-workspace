// Capture reference screenshots of key pages (used as the wireframes in docs/HANDOVER.md).
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? "playwright");
const BASE = process.env.BASE_URL ?? "http://localhost:3200";
async function cookieFor(email) {
  const r = await fetch(`${BASE}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json", origin: BASE }, body: JSON.stringify({ email, password: "demo-pass-2026" }) });
  const c = r.headers.getSetCookie()[0].split(";")[0].split("=");
  return { name: c[0], value: c.slice(1).join("="), url: BASE };
}
const shots = [
  ["admin", "/", "01-leadership-dashboard", "light"], ["rohan", "/", "02-manager-dashboard", "light"], ["priya", "/my-work", "03-my-work", "light"],
  ["rohan", "/approvals", "04-approvals-inbox", "light"], ["sneha", "/purchasing", "05-purchasing", "light"], ["admin", "/projects", "06-projects", "dark"],
  ["admin", "/finance", "07-finance", "light"], ["admin", "/settings/roles", "08-permission-matrix", "light"], ["admin", "/settings/modules", "09-modules", "dark"],
  ["priya", "/people/leave", "10-leave-calendar", "light"], ["admin", "/setup?step=3", "11-setup-wizard", "light"],
];
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
for (const [u, p, name, scheme] of shots) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 }, colorScheme: scheme });
  await ctx.addCookies([await cookieFor(`${u}@aerionix.demo`)]);
  const page = await ctx.newPage(); await page.goto(BASE + p, { waitUntil: "networkidle" });
  await page.screenshot({ path: `docs/screenshots/${name}.png` }); await ctx.close();
}
const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
await m.addCookies([await cookieFor("priya@aerionix.demo")]);
const mp = await m.newPage(); await mp.goto(BASE + "/", { waitUntil: "networkidle" }); await mp.screenshot({ path: "docs/screenshots/12-mobile-home.png" });
await browser.close();
