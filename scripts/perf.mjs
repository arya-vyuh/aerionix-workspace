// Dashboard load timing in headless Chrome. Reports median and p95 of 10 loads per role and network profile.
// Usage: BASE_URL=http://localhost:3200 PLAYWRIGHT_PATH=... node scripts/perf.mjs
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? "playwright");
const BASE = process.env.BASE_URL ?? "http://localhost:3200";
const RUNS = Number(process.env.RUNS ?? 10);
const profiles = [
  { name: "Localhost, no throttling, desktop CPU", net: null, cpu: 1 },
  { name: "Throttled 4G (9 Mbps down, 60 ms RTT) + 4x CPU slowdown (mid-range phone)", net: { offline: false, latency: 60, downloadThroughput: 9e6 / 8, uploadThroughput: 3e6 / 8 }, cpu: 4 },
];
const roles = [["admin@aerionix.demo", "Leadership (Super Admin)"], ["rohan@aerionix.demo", "Department manager"], ["priya@aerionix.demo", "Employee"]];
async function cookieFor(email) {
  const r = await fetch(`${BASE}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json", origin: BASE }, body: JSON.stringify({ email, password: "demo-pass-2026" }) });
  const c = r.headers.getSetCookie()[0].split(";")[0].split("=");
  return { name: c[0], value: c.slice(1).join("="), url: BASE };
}
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return Math.round(s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]); };
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const rows = [];
for (const prof of profiles) for (const [email, label] of roles) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  await ctx.addCookies([await cookieFor(email)]);
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable");
  if (prof.net) await cdp.send("Network.emulateNetworkConditions", prof.net);
  if (process.env.COLD) await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: prof.cpu });
  const t = { ttfb: [], dcl: [], load: [], server: [] };
  for (let i = 0; i <= RUNS; i++) {
    await page.goto(`${BASE}/`, { waitUntil: "load" });
    const n = await page.evaluate(() => { const e = performance.getEntriesByType("navigation")[0]; return { ttfb: e.responseStart, dcl: e.domContentLoadedEventEnd, load: e.loadEventEnd }; });
    const server = Number((await page.textContent("body")).match(/loaded in (\d+) ms/)?.[1] ?? NaN);
    if (i === 0) continue; // warm-up
    t.ttfb.push(n.ttfb); t.dcl.push(n.dcl); t.load.push(n.load); if (!Number.isNaN(server)) t.server.push(server);
  }
  const r = { profile: prof.name, role: label, ttfb_med: pct(t.ttfb, 50), dcl_med: pct(t.dcl, 50), load_med: pct(t.load, 50), load_p95: pct(t.load, 95), server_med: t.server.length ? pct(t.server, 50) : null };
  rows.push(r); console.log(JSON.stringify(r));
  await ctx.close();
}
await browser.close();
