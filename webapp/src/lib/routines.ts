/** Daily routines: small scheduled jobs the agents run once a day. Each one only reads, updates agent memory, raises notices or files proposals.
 *  Nothing here commits the business: a routine cannot send, pay, approve or decide anything; whatever needs a decision becomes a proposal for the owner.
 *  This file is the pure part (what is due, what a routine does to a store). The timer lives in lib/scheduler.ts. */
import type { Store } from "./types";
import { audit } from "./store";
import { emit } from "./agents/bus";
import { briefing } from "./agents/briefing";
import { runFollowUps } from "./agents/followup";
import { estimateFreight } from "./agents/freight";
import { expireStale, EXPIRE_DAYS } from "./governance";
import { syncLeads } from "./agents/registry";
import { snapshotScores } from "./platform/history";
import { saveModelStats } from "./platform/routing";
import { aiLog } from "./ai/gateway";

export type RoutineId = "morning" | "followup" | "freight" | "eod";
export interface RoutineSetting { on: boolean; time: string }
export type RoutineConfig = Record<RoutineId, RoutineSetting>;
export const ROUTINES: { id: RoutineId; name: string; agent: string; time: string; what: string }[] = [
  { id: "morning", name: "Morning briefing", agent: "Orchestrator", time: "08:30", what: "Builds the briefing and tells you how many items need attention." },
  { id: "followup", name: "Follow-up scan", agent: "Follow-up agent", time: "10:00", what: "Looks for quiet buyers and files at most three follow-up drafts as proposals." },
  { id: "freight", name: "Freight staleness check", agent: "Logistics agent", time: "14:00", what: "Notices open shipments whose lane has no recent freight quote." },
  { id: "eod", name: "End-of-day report", agent: "Orchestrator", time: "17:30", what: "Counts the day's events and the pending and decided proposals." },
];
export const ROUTINE_IDS = ROUTINES.map((r) => r.id);
export const FOLLOWUP_BATCH = 3;
export const validTime = (t: unknown): t is string => typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

/** The schedule from settings, with defaults for anything missing or malformed. */
export function routineConfig(s: Pick<Store, "settings">): RoutineConfig {
  const saved = s.settings.routines ?? {}, out = {} as RoutineConfig;
  for (const r of ROUTINES) { const v = saved[r.id]; out[r.id] = { on: typeof v?.on === "boolean" ? v.on : true, time: validTime(v?.time) ? v.time : r.time }; }
  return out;
}
/** Local calendar day and minutes since midnight. tzOffsetMin is what Date.getTimezoneOffset() returns (UTC minus local, in minutes). */
export function localClock(nowMs: number, tzOffsetMin: number) { const d = new Date(nowMs - tzOffsetMin * 60000); return { date: d.toISOString().slice(0, 10), minutes: d.getUTCHours() * 60 + d.getUTCMinutes() }; }
const minutesOf = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);

/** Routines that should run now: switched on, their time has passed today, and they have not run today.
 *  A server that starts late catches up once (today's run); days that were missed entirely are not made up. */
export function dueRoutines(cfg: RoutineConfig, runs: Record<string, string> | undefined, nowMs: number, tzOffsetMin: number): RoutineId[] {
  const { date, minutes } = localClock(nowMs, tzOffsetMin);
  return ROUTINE_IDS.filter((id) => cfg[id].on && minutes >= minutesOf(cfg[id].time) && (runs ?? {})[id] !== date);
}

export interface RoutineResult { id: RoutineId; ran: boolean; summary: string; proposals: number; demo: boolean }
/** Runs one routine on a store. Once per local day unless forced. A demo run is marked as such everywhere it shows and does not use up the day's real run. */
export function runRoutine(s: Store, id: RoutineId, o: { nowMs?: number; tzOffsetMin?: number; force?: boolean; demo?: boolean; texts?: Record<string, { text: string; meaning: string }> } = {}): RoutineResult {
  const def = ROUTINES.find((r) => r.id === id); if (!def) throw new Error(`unknown routine ${id}`);
  const nowMs = o.nowMs ?? Date.now(), tz = o.tzOffsetMin ?? new Date(nowMs).getTimezoneOffset(), { date } = localClock(nowMs, tz), demo = !!o.demo;
  if (!o.force && !demo && (s.routineRuns ?? {})[id] === date) return { id, ran: false, summary: "already ran today", proposals: 0, demo };
  const before = s.proposals.length; let notices: string[];
  if (id === "morning") {
    const closed = demo ? [] : expireStale(s, nowMs);
    const reg = syncLeads(s, nowMs);
    const items = briefing(s), urgent = items.filter((i) => i.priority === 1).length;
    notices = [`Morning briefing ready: ${items.length} item(s), ${urgent} urgent. Open Today.`, ...(reg.moved.length ? [`Lead registry: ${reg.moved.length} lead(s) changed stage overnight.`] : []), ...(closed.length ? [`${closed.length} proposal(s) waited ${EXPIRE_DAYS} days without a decision and were closed: ${closed.join(", ")}.`] : [])];
  } else if (id === "followup") {
    const made = runFollowUps(s, FOLLOWUP_BATCH, o.texts);
    notices = [made.length ? `Follow-up scan: ${made.length} draft(s) filed for your approval.` : "Follow-up scan: nobody needs a follow-up today."];
  } else if (id === "freight") {
    const lanes = new Map<string, string>();
    for (const sh of s.shipments) {
      if (["sailed", "arrived"].includes(sh.status)) continue; const ord = s.orders.find((x) => x.id === sh.orderId); if (!ord) continue;
      const est = estimateFreight(s, ord.destination, ord.container, s.today, undefined, ord.country);
      if (!est || est.stale) lanes.set(`${ord.destination} ${ord.container}`, `${est ? "Freight quote is out of date" : "No freight quote stored"} for ${ord.destination} ${ord.container} (${sh.id}). Ask the forwarder for a fresh rate.`);
    }
    notices = lanes.size ? [...lanes.values()].slice(0, 3) : ["Freight check: every lane with an open shipment has a recent quote."];
  } else {
    const today = (iso?: string) => !!iso && localClock(Date.parse(iso), tz).date === date;
    const ev = (s.events ?? []).filter((e) => today(e.t)).length, pending = s.proposals.filter((p) => p.status === "pending").length, done = s.proposals.filter((p) => p.status !== "pending" && today(p.decidedAt)).length;
    notices = [`End of day: ${ev} event(s) recorded, ${pending} proposal(s) waiting for you, ${done} decided today.`];
    if (!demo) { saveModelStats(s, aiLog(), date); const snap = snapshotScores(s, nowMs, date), off = snap.cards.filter((c) => c.status === "off").length; notices.push(`Scorecards saved for ${date}${off ? `: ${off} agent(s) off target` : ""}. See Evaluation.`); }
  }
  if (demo) notices = notices.map((n) => `[Demo run] ${n}`);
  const e = emit(s, "routine.completed", def.agent, { routine: id, demo }); e.notices.push(...notices);
  audit(s, def.agent, "routine.run", `${id}${demo ? " (demo run)" : ""}: ${notices[0]}`);
  if (!demo) (s.routineRuns ??= {})[id] = date;
  return { id, ran: true, summary: notices[0], proposals: s.proposals.length - before, demo };
}

/** Runs a job per id; one that throws is reported and never stops the others. */
export function runSafely<T>(ids: RoutineId[], job: (id: RoutineId) => T): { id: RoutineId; ok: boolean; result?: T; error?: string }[] {
  return ids.map((id) => { try { return { id, ok: true, result: job(id) }; } catch (e) { return { id, ok: false, error: e instanceof Error ? e.message : String(e) }; } });
}
