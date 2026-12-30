/** In-process timer for the daily routines. One per server process (guarded, so dev hot reload does not start a second one). Needs a long-running Node server:
 *  on serverless hosts there is no process to keep a timer in. Writes go through transact(); a failing routine is logged and never blocks the others. */
import { load, transact, audit } from "./store";
import { aiConfig } from "./ai/gateway";
import { dueRoutines, routineConfig, runRoutine, runSafely, ROUTINE_IDS, FOLLOWUP_BATCH, type RoutineId, type RoutineResult } from "./routines";

interface State { timer?: ReturnType<typeof setInterval>; demo?: ReturnType<typeof setTimeout>[]; demoUntil?: number; started?: number }
const g = globalThis as unknown as { __routineScheduler?: State };
const state = (): State => (g.__routineScheduler ??= {});
export const TICK_MS = 30000, DEMO_STEP_MS = 9000;

function runOne(id: RoutineId, o: Parameters<typeof runRoutine>[2] = {}): RoutineResult { return transact((s) => runRoutine(s, id, o)); }
function report(rows: ReturnType<typeof runSafely<RoutineResult>>) {
  for (const r of rows) if (!r.ok) { try { transact((s) => audit(s, "system", "routine.failed", `${r.id}: ${r.error}`)); } catch { /* the log itself failed: nothing more to do */ } }
  return rows;
}
/** One scheduler pass: run whatever is due right now. */
export function tick() {
  const s = load(), due = dueRoutines(routineConfig(s), s.routineRuns, Date.now(), new Date().getTimezoneOffset());
  if (due.includes("followup") && aiConfig()) { due.splice(due.indexOf("followup"), 1); void followUps(); }   // with a model: the drafts are written first, in each buyer's language
  return report(runSafely(due, (id) => runOne(id)));
}
let writing = false;
async function followUps() {
  if (writing) return; writing = true;
  try { const texts = await import("./sales/autopilot").then((m) => m.followUpTexts(FOLLOWUP_BATCH)).catch(() => ({})); report(runSafely(["followup"], (id) => runOne(id, { texts }))); } finally { writing = false; }
}
/** Owner pressed "Run routines now": all four, regardless of the clock. */
export function runAllNow() { return report(runSafely(ROUTINE_IDS, (id) => runOne(id, { force: true }))); }
/** Compressed demo clock: one marked demo run of each routine, a few seconds apart, about half a minute in total. Only one demo at a time. */
export function startDemo(): { started: boolean; seconds: number } {
  const st = state(), seconds = Math.round((DEMO_STEP_MS * (ROUTINE_IDS.length - 1) + 1000) / 1000);
  if (st.demoUntil && st.demoUntil > Date.now()) return { started: false, seconds };
  st.demoUntil = Date.now() + DEMO_STEP_MS * ROUTINE_IDS.length;
  st.demo = ROUTINE_IDS.map((id, i) => { const t = setTimeout(() => report(runSafely([id], (x) => runOne(x, { demo: true }))), 1000 + i * DEMO_STEP_MS); t.unref?.(); return t; });
  return { started: true, seconds };
}
export function startScheduler() {
  const st = state(); if (st.timer) return false;
  const both = () => {
    const ops = () => void import("./ops/bot").then((m) => m.opsTick()).catch(() => { /* next tick tries again */ });
    let paused = false; try { paused = !!load().settings.paused; } catch { /* unreadable for a moment: the next pass sees it */ return; }
    if (paused) return ops();   // the owner pressed Pause: only the health checks and the Operations bot go on
    try { tick(); } catch { /* next tick tries again */ } void import("./content/day").then((m) => m.contentTick()).catch(() => { /* next tick tries again */ });
    ops();
    void import("./sales/run").then((m) => { void m.lettersTick().catch(() => { /* next pass tries again */ }); void m.addressTick().catch(() => { /* next pass */ }); return m.salesTick(); }).catch((e) => { try { transact((s) => audit(s, "Buyer researcher", "prospects.failed", String(e instanceof Error ? e.message : e).slice(0, 200))); } catch { /* the log itself failed */ } });   // once a day: new buyers and due outreach
    void import("./mail/outbox").then(async (m) => { await m.outboxTick(); await m.inboxTick(); }).catch(() => { /* next pass tries again */ });   // letters the owner approved, and who answered
    void import("./sales/autopilot").then((m) => m.autopilotTick()).catch(() => { /* next pass tries again */ });   // prepares the next step of every deal, for approval
    void import("./ycloud").then((m) => m.ycloudTick()).catch(() => { /* next pass tries again */ });   // WhatsApp: is the delivery still on?
    void import("./ads/live").then((m) => m.adsTick()).catch(() => { /* next pass tries again */ });   // Meta Ads results, every three hours
    void import("./market/check").then((m) => m.marketTick()).catch(() => { /* next pass tries again */ });   // sea routes: about once in two weeks, when a note runs out
    void import("./site/tick").then((m) => m.siteTick()).catch(() => { /* next tick tries again */ }); };   // krakacoal.com: leads, blog (every 30 min, only when SITE_* is set)   // Division 7 checks (every 10 min) and Bot Operasi
  st.started = Date.now(); st.timer = setInterval(both, TICK_MS); st.timer.unref?.();
  const first = setTimeout(both, 3000); first.unref?.();
  return true;
}
export const schedulerState = () => { const st = state(); return { running: !!st.timer, startedAt: st.started ?? null, demoRunning: !!st.demoUntil && st.demoUntil > Date.now() }; };
