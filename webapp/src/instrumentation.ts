/** Runs once when the Node server starts: starts the daily-routine scheduler. Not used during the build and not on the edge runtime. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    process.env.TZ = process.env.APP_TZ || "Asia/Jakarta";   // routine times and "today" follow Jakarta time unless APP_TZ says otherwise            // keep this exact form: it lets the bundler leave the Node-only code out of the edge build
    // The content bot's token may be set under its clearer name; the older name still works.
    if (!process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CONTENT_BOT_TOKEN) process.env.TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_CONTENT_BOT_TOKEN;
    (await import("./lib/reach")).patient();
    const { startScheduler } = await import("./lib/scheduler");
    if (process.env.ROUTINES !== "off") startScheduler();
    if (process.env.TELEGRAM_BOT_TOKEN) { const { startTelegram } = await import("./lib/content/telegram"); startTelegram(); }
    if (process.env.TELEGRAM_LEADS_BOT_TOKEN) { const { startLeadsBot } = await import("./lib/leads/bot"); startLeadsBot(); }
    if (process.env.TELEGRAM_OPS_BOT_TOKEN) { const { startOpsBot } = await import("./lib/ops/bot"); startOpsBot(); }
    if (process.env.AISSTREAM_API_KEY) { const { startAis } = await import("./lib/ops/ais"); startAis(); }
  }
}
