/** Runs once when the Node server starts: starts the daily-routine scheduler. Not used during the build and not on the edge runtime. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    process.env.TZ = process.env.APP_TZ || "Asia/Jakarta";   // routine times and "today" follow Jakarta time unless APP_TZ says otherwise            // keep this exact form: it lets the bundler leave the Node-only code out of the edge build
    const { startScheduler } = await import("./lib/scheduler");
    if (process.env.ROUTINES !== "off") startScheduler();
  }
}
