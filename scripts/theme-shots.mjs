// Screenshot pages in every theme. Usage: node scripts/theme-shots.mjs [outDir] [path ...]
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? "playwright");
const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const out = process.argv[2] ?? "docs/screenshots/themes"; mkdirSync(out, { recursive: true });
const paths = process.argv.slice(3).length ? process.argv.slice(3) : ["/"];
const user = process.env.SHOT_USER ?? "rohan@aerionix.demo";
const r = await fetch(`${BASE}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json", origin: BASE }, body: JSON.stringify({ email: user, password: "demo-pass-2026" }) });
const raw = r.headers.getSetCookie()[0].split(";")[0]; const [name, ...v] = raw.split("=");
const combos = (process.env.COMBOS ?? "aerionix:dark,aerionix:light,graphite:light,graphite:dark,midnight:dark,midnight:light,contrast:light,contrast:dark").split(",").map((c) => c.split(":"));
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
for (const [palette, theme] of combos) {
  await fetch(`${BASE}/api/me`, { method: "PATCH", headers: { "content-type": "application/json", origin: BASE, cookie: raw }, body: JSON.stringify({ palette, theme }) });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies([{ name, value: v.join("="), url: BASE }]);
  const page = await ctx.newPage();
  for (const p of paths) { await page.goto(BASE + p, { waitUntil: "networkidle" }); await page.waitForTimeout(400);
    await page.screenshot({ path: `${out}/${palette}-${theme}${p === "/" ? "" : p.replace(/\W+/g, "-")}.png`, fullPage: !!process.env.FULL }); }
  await ctx.close();
}
await fetch(`${BASE}/api/me`, { method: "PATCH", headers: { "content-type": "application/json", origin: BASE, cookie: raw }, body: JSON.stringify({ palette: null, theme: "system" }) });
await browser.close();
