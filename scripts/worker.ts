import { runJobs, scheduleDaily } from "../lib/jobs";
/** Background worker: `npm run worker`. Schedules daily reminders and drains the job queue every 10s. */
async function loop() {
  for (;;) {
    try { await scheduleDaily(); const n = await runJobs(50); if (n) console.log(new Date().toISOString(), "processed", n); }
    catch (e) { console.error(e); }
    if (process.argv.includes("--once")) process.exit(0);
    await new Promise((r) => setTimeout(r, 10_000));
  }
}
loop();
