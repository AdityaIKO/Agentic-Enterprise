/** What Division 7 needs to know about this server process (scheduler, bot loops), and the periodic check that the scheduler runs. */
import { transact, load } from "../store";
import { runReliability, VERIFY_AFTER_MS, type Finding, type Runtime, type Verified } from "../agents/reliability";
import { setModelPause } from "../ai/gateway";
import { diagnose, proposeFixes, type Diagnosis } from "./fixes";
import type { Proposal } from "../types";
import { schedulerState } from "../scheduler";
import { syncLeads } from "../agents/registry";
import { aisStatus } from "./ais";

export const CHECK_EVERY_MS = 10 * 60000;
export function runtime(now = Date.now()): Runtime {
  const bots = (globalThis as unknown as { __bots?: Record<string, { running: boolean }> }).__bots ?? {};
  const a = aisStatus();
  return { scheduler: schedulerState().running, bots: Object.fromEntries(Object.entries(bots).map(([k, v]) => [k, v.running])), env: process.env, now, ais: { state: a.state, since: a.since, lastMessage: a.lastMessage, error: a.error } };
}
export interface CheckResult { fresh: { f: Finding; d: Diagnosis; proposal?: Proposal }[]; verified: Verified[] }
/** Runs the checks when the last run is older than CHECK_EVERY_MS, when a repair is due to be verified, or when forced.
 *  New warnings and critical findings are diagnosed (thinker model, else rules) and get a repair or note proposal for the owner. */
export async function checkReliability(o: { force?: boolean; now?: number; diagnose?: typeof diagnose } = {}): Promise<CheckResult> {
  const now = o.now ?? Date.now(), s0 = load(), last = s0.reliability?.lastRun;
  setModelPause(s0.settings.aiPausedUntil);                                   // the pause survives a restart
  const verifyDue = Object.values(s0.reliability?.verify ?? {}).some((v) => now - Date.parse(v.at) >= VERIFY_AFTER_MS);
  if (!o.force && !verifyDue && last && now - Date.parse(last) < CHECK_EVERY_MS) return { fresh: [], verified: [] };
  const r = transact((s) => { syncLeads(s, now); return runReliability(s, runtime(now)); });   // the lead registry is brought up to date on the same 10-minute beat
  const found = await Promise.all(r.fresh.map(async (f) => ({ f, d: await (o.diagnose ?? diagnose)(f) })));
  const props = found.length ? transact((s) => proposeFixes(s, found)) : {};
  return { fresh: found.map((x) => ({ ...x, proposal: props[x.f.key] })), verified: r.verified };
}
