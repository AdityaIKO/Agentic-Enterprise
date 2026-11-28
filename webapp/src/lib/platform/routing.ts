/** Approval-based routing and model choice per role (workstream 6, the ML part).
 *
 *  Approval model: the chance the owner approves a proposal, learned from his own past decisions.
 *  It is a smoothed rate per (agent, action type), shrunk toward the agent's rate, which is shrunk toward the overall rate
 *  (empirical Bayes with a prior of K decisions at each level). Small, explainable, and honest about little data.
 *  Evaluated on a time split: fit on older decisions, score on the newest ones, against the baseline of the overall rate.
 *  Used to order the approval queue and to flag proposals that look likely to be rejected. It never decides anything.
 *
 *  Model choice: per role, the calls each model made (failures, fallbacks, speed, cost) are saved daily, and the
 *  recommendation is the cheapest model whose failure rate is within a few points of the best one with enough calls. */
import type { Store, Proposal } from "../types";
import { ownerDecided, platform } from "./history";
import type { AiCall } from "../ai/gateway";

export const K = 4, MIN_TEST = 8;
type Decided = Pick<Proposal, "agent" | "action" | "status" | "decidedAt" | "editedFrom" | "reason" | "createdAt">;
const approved = (p: Decided) => p.status === "approved";

export interface ApprovalModel { n: number; overall: number; agent: Record<string, { n: number; rate: number }>; pair: Record<string, { n: number; rate: number }> }
const pairKey = (agent: string, type: string) => `${agent}|${type}`;

export function fitApproval(decided: Decided[]): ApprovalModel {
  const n = decided.length, yes = decided.filter(approved).length, overall = (yes + 1) / (n + 2);
  const tally = (key: (p: Decided) => string) => { const m: Record<string, { n: number; yes: number }> = {}; for (const p of decided) { const x = (m[key(p)] ??= { n: 0, yes: 0 }); x.n++; if (approved(p)) x.yes++; } return m; };
  const ta = tally((p) => p.agent), tp = tally((p) => pairKey(p.agent, p.action.type));
  const agent: ApprovalModel["agent"] = {}; for (const [k, v] of Object.entries(ta)) agent[k] = { n: v.n, rate: (v.yes + K * overall) / (v.n + K) };
  const pair: ApprovalModel["pair"] = {}; for (const [k, v] of Object.entries(tp)) { const base = agent[k.split("|")[0]]?.rate ?? overall; pair[k] = { n: v.n, rate: (v.yes + K * base) / (v.n + K) }; }
  return { n, overall, agent, pair };
}

export function predictApproval(m: ApprovalModel, p: Pick<Proposal, "agent" | "action">): { p: number; basis: string } {
  const pr = m.pair[pairKey(p.agent, p.action.type)]; if (pr) return { p: pr.rate, basis: `${pr.n} past decision(s) on this agent and action` };
  const ag = m.agent[p.agent]; if (ag) return { p: ag.rate, basis: `${ag.n} past decision(s) on this agent, none on this action` };
  return { p: m.overall, basis: m.n ? `no history for this agent; overall rate from ${m.n} decision(s)` : "no decisions yet" };
}

const brier = (ps: number[], ys: number[]) => ps.reduce((a, p, i) => a + (p - ys[i]) ** 2, 0) / ps.length;
const logLoss = (ps: number[], ys: number[]) => -ps.reduce((a, p, i) => { const q = Math.min(1 - 1e-6, Math.max(1e-6, p)); return a + (ys[i] ? Math.log(q) : Math.log(1 - q)); }, 0) / ps.length;

export interface ApprovalEval { ready: boolean; note: string; train: number; test: number; split?: string; model?: { brier: number; logLoss: number; accuracy: number }; baseline?: { brier: number; logLoss: number; accuracy: number }; better?: boolean }
/** Time split: the oldest share of decisions trains, the newest share tests. Baseline: the training set's overall approval rate. */
export function evaluateApproval(s: Pick<Store, "proposals">, testShare = 0.3): ApprovalEval {
  const all = s.proposals.filter(ownerDecided).sort((a, b) => a.decidedAt!.localeCompare(b.decidedAt!));
  const cut = Math.floor(all.length * (1 - testShare)), train = all.slice(0, cut), test = all.slice(cut);
  if (test.length < MIN_TEST || train.length < MIN_TEST) return { ready: false, train: train.length, test: test.length, note: `Needs at least ${Math.ceil(MIN_TEST / testShare)} decisions you made yourself; there are ${all.length}.` };
  const m = fitApproval(train), ys = test.map((p) => (approved(p) ? 1 : 0)), pm = test.map((p) => predictApproval(m, p).p), pb = test.map(() => m.overall);
  const acc = (ps: number[]) => ps.filter((p, i) => (p >= 0.5 ? 1 : 0) === ys[i]).length / ys.length;
  const model = { brier: brier(pm, ys), logLoss: logLoss(pm, ys), accuracy: acc(pm) }, baseline = { brier: brier(pb, ys), logLoss: logLoss(pb, ys), accuracy: acc(pb) };
  const better = model.brier < baseline.brier;
  return { ready: true, train: train.length, test: test.length, split: test[0].decidedAt!.slice(0, 10), model, baseline, better,
    note: better ? "Per-agent, per-action rates predict your newer decisions better than one overall rate." : "Not better than one overall rate yet: the queue keeps its normal order." };
}

export const LIKELY_REJECT = 0.35;
/** Pending proposals with a predicted approval chance. Ordering is used only when the time-split check shows the model beats the baseline. */
export function rankQueue(s: Pick<Store, "proposals">, ev = evaluateApproval(s)) {
  const m = fitApproval(s.proposals.filter(ownerDecided)), pending = s.proposals.filter((p) => p.status === "pending");
  const rows = pending.map((p) => { const r = predictApproval(m, p); return { id: p.id, agent: p.agent, title: p.title, type: p.action.type, level: p.level, createdAt: p.createdAt, p: r.p, basis: r.basis, flag: ev.ready && ev.better === true && r.p < LIKELY_REJECT }; });
  if (ev.ready && ev.better) rows.sort((a, b) => b.level - a.level || a.p - b.p || a.createdAt.localeCompare(b.createdAt));   // risky first, so they get a careful look
  else rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return { ordered: !!(ev.ready && ev.better), rows };
}

// ---- model choice per role

export interface ModelDay { date: string; role: string; model: string; calls: number; failures: number; fallbacks: number; ms: number; costUsd: number }
/** Adds the gateway calls since the last save to the per-day, per-role, per-model tally. */
export function saveModelStats(s: Store, log: AiCall[], date: string): number {
  const p = platform(s);
  const since = p.modelSavedTo ?? "", fresh = log.filter((c) => c.t > since); if (!fresh.length) return 0;
  const days = (p.modelDays ??= []);
  for (const c of fresh) {
    const role = c.role ?? "writer"; let d = days.find((x) => x.date === date && x.role === role && x.model === c.model);
    if (!d) { d = { date, role, model: c.model, calls: 0, failures: 0, fallbacks: 0, ms: 0, costUsd: 0 }; days.push(d); }
    d.calls++; if (!c.ok || c.usedFallback) d.failures++; if (c.usedFallback) d.fallbacks++; d.ms += c.ms; d.costUsd += c.costUsd;   // failures: calls whose answer was not used
  }
  p.modelSavedTo = fresh.map((c) => c.t).sort().at(-1); p.modelDays = days.slice(-2000);
  return fresh.length;
}

export const MIN_CALLS = 20, SLACK = 0.03;
export interface RoleChoice { role: string; models: { model: string; calls: number; failRate: number; avgMs: number; costPerCall: number }[]; pick: string | null; note: string }
export function chooseModels(s: Store, days = 30, now = Date.now()): RoleChoice[] {
  const since = new Date(now - days * 86400000).toISOString().slice(0, 10);
  const rows = (platform(s).modelDays ?? []).filter((d) => d.date >= since), roles = [...new Set(rows.map((d) => d.role))].sort();
  return roles.map((role) => {
    const by = new Map<string, ModelDay>(); for (const d of rows.filter((x) => x.role === role)) { const a = by.get(d.model) ?? { ...d, calls: 0, failures: 0, fallbacks: 0, ms: 0, costUsd: 0 }; a.calls += d.calls; a.failures += d.failures; a.fallbacks += d.fallbacks; a.ms += d.ms; a.costUsd += d.costUsd; by.set(d.model, a); }
    const models = [...by.values()].map((a) => ({ model: a.model, calls: a.calls, failRate: a.failures / a.calls, avgMs: a.ms / a.calls, costPerCall: a.costUsd / a.calls })).sort((a, b) => b.calls - a.calls);
    const enough = models.filter((m) => m.calls >= MIN_CALLS);
    if (!enough.length) return { role, models, pick: null, note: `Fewer than ${MIN_CALLS} calls on any model in ${days} days: no recommendation yet.` };
    if (enough.length === 1) return { role, models, pick: enough[0].model, note: `Only one model has enough calls; nothing to compare it with. Failure or fallback rate ${(enough[0].failRate * 100).toFixed(1)}%.` };
    const best = Math.min(...enough.map((m) => m.failRate)), ok = enough.filter((m) => m.failRate <= best + SLACK).sort((a, b) => a.costPerCall - b.costPerCall || a.avgMs - b.avgMs);
    return { role, models, pick: ok[0].model, note: `Cheapest model within ${SLACK * 100} points of the lowest failure rate (${(best * 100).toFixed(1)}%). Change it in .env if you agree.` };
  });
}
