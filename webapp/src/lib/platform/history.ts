/** Evaluation over time (workstream 6). Two kinds of history, kept honest about where each number comes from:
 *   - scorecard snapshots: once a day (end-of-day routine) every agent's measures are saved, so the dashboard shows them over time.
 *     History starts on the day the snapshots start; nothing is back-filled or estimated.
 *   - the owner's decisions per agent per week: computed from the proposals and feedback themselves, so this history is exact back to day one.
 *  Stored under the platform key (contract 5). */
import type { Store } from "../types";
import { scorecards, type Score } from "../agents/goals";
import { BRIEFS, briefOf } from "../agents/briefs";

export const KEEP_DAYS = 180;
export interface Snapshot { date: string; cards: { id: string; agent: string; status: Score["status"]; scores: Pick<Score, "id" | "label" | "value" | "shown" | "status" | "n">[] }[] }
export interface PlatformData { site?: import("../site/leads").SiteData; snapshots?: Snapshot[]; modelDays?: import("./routing").ModelDay[]; modelSavedTo?: string; reports?: { week: string; t: string; text: string; byModel: boolean }[] }
export const platform = (s: Store): PlatformData => (s.platform ??= {});

/** Saves today's scorecards once per date (a second call the same day replaces the first, so the latest numbers win). */
export function snapshotScores(s: Store, now = Date.now(), date = new Date(now).toISOString().slice(0, 10)): Snapshot {
  const snap: Snapshot = { date, cards: scorecards(s, BRIEFS, now).map((c) => ({ id: c.id, agent: c.agent, status: c.status, scores: c.scores.map(({ id, label, value, shown, status, n }) => ({ id, label, value, shown, status, n })) })) };
  const p = platform(s), list = (p.snapshots ??= []).filter((x) => x.date !== date);
  list.push(snap); list.sort((a, b) => a.date.localeCompare(b.date));
  p.snapshots = list.slice(-KEEP_DAYS);
  return snap;
}

/** One measure's values over the saved days, oldest first. */
export function series(s: Store, cardId: string, measureId: string): { date: string; value: number | null; shown: string; status: Score["status"] }[] {
  return (platform(s).snapshots ?? []).flatMap((d) => { const sc = d.cards.find((c) => c.id === cardId)?.scores.find((x) => x.id === measureId); return sc ? [{ date: d.date, value: sc.value, shown: sc.shown, status: sc.status }] : []; });
}

/** Monday of the ISO week a date falls in, as YYYY-MM-DD. */
export function weekOf(iso: string): string { const d = new Date(iso.slice(0, 10) + "T00:00:00Z"); const wd = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - wd); return d.toISOString().slice(0, 10); }

const SYSTEM_REASON = /No decision in \d+ days|newer (position|B\/L draft)|replaced|A newer/i;
/** True when the owner decided it (not the system closing or replacing it). */
export const ownerDecided = (p: Store["proposals"][number]) => p.status !== "pending" && !!p.decidedAt && !(p.status === "rejected" && SYSTEM_REASON.test(p.reason?.text ?? ""));

export interface WeekRow { week: string; agent: string; brief?: string; made: number; approved: number; edited: number; rejected: number; sentAsIs: number; sentEdited: number }
/** The owner's decisions per agent per week, from the proposals and the feedback log. */
export function decisionsByWeek(s: Store, weeks = 12, now = Date.now()): WeekRow[] {
  const since = weekOf(new Date(now - (weeks - 1) * 7 * 86400000).toISOString()), rows = new Map<string, WeekRow>();
  const row = (week: string, agent: string) => { const k = `${week}|${agent}`; let r = rows.get(k); if (!r) { r = { week, agent, brief: briefOf(agent)?.id, made: 0, approved: 0, edited: 0, rejected: 0, sentAsIs: 0, sentEdited: 0 }; rows.set(k, r); } return r; };
  for (const p of s.proposals) {
    const wk = weekOf(p.createdAt); if (wk >= since) row(wk, p.agent).made++;
    if (!ownerDecided(p)) continue; const wd = weekOf(p.decidedAt!); if (wd < since) continue;
    const r = row(wd, p.agent); if (p.status === "rejected") r.rejected++; else if (p.editedFrom) r.edited++; else r.approved++;
  }
  for (const f of s.feedback ?? []) { const wk = weekOf(f.t); if (wk < since) continue; if (f.kind === "sent_as_is") row(wk, f.agent).sentAsIs++; else if (f.kind === "sent_diff") row(wk, f.agent).sentEdited++; }
  return [...rows.values()].sort((a, b) => a.week.localeCompare(b.week) || a.agent.localeCompare(b.agent));
}
