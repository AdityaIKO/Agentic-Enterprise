import "../content/test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "../store";
import type { Proposal, Store } from "../types";
import type { AiConfig } from "../ai/gateway";
import { snapshotScores, series, decisionsByWeek, weekOf, platform, KEEP_DAYS } from "./history";
import { fitApproval, predictApproval, evaluateApproval, rankQueue, saveModelStats, chooseModels, MIN_CALLS } from "./routing";
import { reportFacts, weeklyReport, saveReport } from "./report";

const DAY = 86400000, T0 = Date.parse("2026-09-07T03:00:00Z");
let n = 0;
function prop(agent: string, type: string, status: Proposal["status"], day: number, extra: Partial<Proposal> = {}): Proposal {
  const t = new Date(T0 + day * DAY).toISOString();
  return { id: `P-${++n}`, agent, title: `${agent} ${type}`, summary: "", action: { type, data: {} }, level: 3, status, createdAt: t, decidedAt: status === "pending" ? undefined : t, ...extra };
}

test("weeks start on Monday", () => {
  assert.equal(weekOf("2026-11-28"), "2026-11-23");
  assert.equal(weekOf("2026-11-23T23:00:00Z"), "2026-11-23");
  assert.equal(weekOf("2026-11-29"), "2026-11-23");
});

test("a daily snapshot keeps one entry per date, in order, and a measure reads back as a series", () => {
  const s = structuredClone(load()) as Store; s.platform = {};
  snapshotScores(s, T0 + 2 * DAY); snapshotScores(s, T0); snapshotScores(s, T0);
  const snaps = platform(s).snapshots!;
  assert.deepEqual(snaps.map((x) => x.date), ["2026-09-07", "2026-09-09"]);
  const c = snaps[0].cards[0], m = c.scores[0];
  assert.equal(series(s, c.id, m.id).length, 2);
  for (let d = 0; d < KEEP_DAYS + 5; d++) snapshotScores(s, T0 + d * DAY);
  assert.equal(platform(s).snapshots!.length, KEEP_DAYS);
});

test("decisions per week count the owner's decisions, not the system closing a proposal", () => {
  const s = { proposals: [prop("Quote agent", "send_quote", "approved", 0), prop("Quote agent", "send_quote", "approved", 1, { editedFrom: "old" }), prop("Quote agent", "send_quote", "rejected", 1, { reason: { code: "other", text: "No decision in 14 days" } }), prop("Quote agent", "send_quote", "rejected", 2, { reason: { code: "price" } })], feedback: [] } as unknown as Store;
  const rows = decisionsByWeek(s, 4, T0 + 3 * DAY), r = rows.find((x) => x.agent === "Quote agent")!;
  assert.equal(r.made, 4); assert.equal(r.approved, 1); assert.equal(r.edited, 1); assert.equal(r.rejected, 1);
});

test("the approval model shrinks small groups toward the agent's and the overall rate", () => {
  const d = [...Array(10)].map((_, i) => prop("Quote agent", "send_quote", i < 9 ? "approved" : "rejected", i)), r = [prop("Follow-up agent", "send_reminder", "rejected", 1)];
  const m = fitApproval([...d, ...r]);
  const q = predictApproval(m, { agent: "Quote agent", action: { type: "send_quote", data: {} } }), f = predictApproval(m, { agent: "Follow-up agent", action: { type: "send_reminder", data: {} } });
  assert.ok(q.p > 0.75 && q.p < 0.9, String(q.p));
  assert.ok(f.p > 0.4 && f.p < m.overall, `one rejection should pull down, not to zero: ${f.p}`);
  const none = predictApproval(m, { agent: "New agent", action: { type: "x", data: {} } });
  assert.equal(none.p, m.overall); assert.match(none.basis, /no history/);
});

test("the time-split check beats the baseline when agents differ, and only then reorders the queue", () => {
  const ps: Proposal[] = [];
  for (let i = 0; i < 40; i++) { ps.push(prop("Quote agent", "send_quote", i % 10 ? "approved" : "rejected", i)); ps.push(prop("Marketing agent", "budget_split", i % 5 ? "rejected" : "approved", i)); }
  ps.push(prop("Quote agent", "send_quote", "pending", 50), prop("Marketing agent", "budget_split", "pending", 51));
  const ev = evaluateApproval({ proposals: ps });
  assert.ok(ev.ready && ev.better, ev.note); assert.ok(ev.model!.brier < ev.baseline!.brier);
  const q = rankQueue({ proposals: ps }, ev);
  assert.ok(q.ordered); assert.equal(q.rows[0].agent, "Marketing agent"); assert.ok(q.rows[0].flag); assert.ok(!q.rows[1].flag);
  const few = evaluateApproval({ proposals: ps.slice(0, 6) });
  assert.equal(few.ready, false); assert.match(few.note, /Needs at least/);
  assert.equal(rankQueue({ proposals: ps.slice(0, 6).concat(ps.slice(-2)) }).ordered, false);
});

test("model choice: no pick with few calls, the cheapest model within a few points of the best failure rate otherwise", () => {
  const s = { platform: {} } as unknown as Store, t = (i: number) => new Date(T0 + i * 1000).toISOString();
  const call = (i: number, model: string, ok: boolean, cost: number) => ({ t: t(i), task: "x", role: "reader" as const, model, ok, usedFallback: !ok, ms: 100, tokensIn: 1, tokensOut: 1, costUsd: cost });
  saveModelStats(s, [call(1, "big", true, 0.01)], "2026-09-07");
  assert.equal(chooseModels(s, 30, T0).find((c) => c.role === "reader")!.pick, null);
  const log = [...Array(MIN_CALLS * 4)].map((_, i) => call(i + 2, i % 2 ? "big" : "small", i !== 0, i % 2 ? 0.01 : 0.001));
  assert.equal(saveModelStats(s, log, "2026-09-07"), log.length);
  assert.equal(saveModelStats(s, log, "2026-09-07"), 0, "the same calls are not counted twice");
  const c = chooseModels(s, 30, T0 + DAY).find((x) => x.role === "reader")!;
  assert.equal(c.pick, "small"); assert.match(c.note, /Cheapest/);
});

test("the weekly report is built from rules; a model rewrite that adds a number is dropped", async () => {
  const s = structuredClone(load()) as Store; s.platform = {};
  snapshotScores(s);
  const f = reportFacts(s); assert.deepEqual(f.sections.map((x) => x.title), ["Goals", "Your decisions", "Approval model", "Models"]);
  const off = await weeklyReport(s, { cfg: null }); assert.equal(off.byModel, false); assert.match(off.text, /Week of/);
  const cfg = { baseUrl: "http://model.test/v1", apiKey: "", model: "m", reviewModel: "m", priceInPerM: 0, priceOutPerM: 0, timeoutMs: 1000, roles: {} } as AiConfig;
  const liar = await weeklyReport(s, { cfg, transport: async () => ({ text: JSON.stringify({ text: "All good. You saved 12345 dollars." }) }) });
  assert.equal(liar.byModel, false);
  const honest = await weeklyReport(s, { cfg, transport: async () => ({ text: JSON.stringify({ text: "Here is your week in short." }) }) });
  assert.equal(honest.byModel, true); assert.match(honest.text, /^Here is your week in short\.\n\nWeek of/);
  saveReport(s, honest); saveReport(s, honest); assert.equal(platform(s).reports!.length, 1);
  assert.doesNotMatch(off.text, /—/);
});
