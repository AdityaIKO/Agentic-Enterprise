import { test } from "node:test";
import assert from "node:assert/strict";
import { seedStore } from "./seed";
import { tierOf } from "./tiers";
import { auditIntact } from "./store";
import type { BuyerProfile, Store } from "./types";
import { ROUTINES, ROUTINE_IDS, dueRoutines, routineConfig, runRoutine, runSafely, localClock, validTime, FOLLOWUP_BATCH } from "./routines";
import { directivesForEvent } from "./office/sim";
import { officeView } from "./office/feed";

const at = (iso: string) => Date.parse(iso);
const quiet = (n: number, today: string): BuyerProfile => { const t = new Date(Date.parse(today) - 20 * 86400000).toISOString(); return { id: `b-${n}`, name: `Sample Buyer ${n}`, channels: ["email"], languages: ["Latin script"], firstSeen: t, lastSeen: t, stage: "engaged",
  intent: { level: "warm", score: 5, reasons: [] }, interests: { categories: { coconut: 1 }, products: {}, qtyT: [], destinations: {}, incoterms: {}, packaging: {}, targetVsListPct: [] }, counts: { inquiries: 1, quotes: 0, orders: 0, won: 0, lost: 0 }, flags: [], trust: null, timeline: [{ t, type: "inquiry", ref: `RFQ-${n}`, note: "asked about coconut charcoal" }] }; };
const withQuietBuyers = (k = 5): Store => { const s = seedStore(); s.buyers = {}; for (let i = 1; i <= k; i++) s.buyers[`b-${i}`] = quiet(i, s.today); return s; };

test("routines: defaults, settings override, malformed settings fall back", () => {
  const s = seedStore(); assert.deepEqual(routineConfig(s), { morning: { on: true, time: "08:30" }, followup: { on: true, time: "10:00" }, freight: { on: true, time: "14:00" }, eod: { on: true, time: "17:30" } });
  s.settings.routines = { morning: { on: false, time: "07:15" }, eod: { on: true, time: "25:99" } }; const c = routineConfig(s);
  assert.deepEqual(c.morning, { on: false, time: "07:15" }); assert.equal(c.eod.time, "17:30"); assert.equal(c.followup.time, "10:00");
  for (const ok of ["00:00", "08:30", "23:59"]) assert.ok(validTime(ok)); for (const bad of ["24:00", "8:30", "08:60", "", 830, null]) assert.ok(!validTime(bad));
  assert.equal(ROUTINES.length, 4);
});

test("routines: due only after their time, once per local day, off means off", () => {
  const cfg = routineConfig(seedStore()), runs: Record<string, string> = {};
  assert.deepEqual(dueRoutines(cfg, runs, at("2026-03-02T08:29:00Z"), 0), []);
  assert.deepEqual(dueRoutines(cfg, runs, at("2026-03-02T08:30:00Z"), 0), ["morning"]);
  runs.morning = "2026-03-02"; assert.deepEqual(dueRoutines(cfg, runs, at("2026-03-02T09:59:00Z"), 0), []);
  assert.deepEqual(dueRoutines(cfg, runs, at("2026-03-02T14:05:00Z"), 0), ["followup", "freight"]);
  assert.deepEqual(dueRoutines({ ...cfg, freight: { on: false, time: "14:00" } }, runs, at("2026-03-02T14:05:00Z"), 0), ["followup"]);
  assert.deepEqual(dueRoutines(cfg, runs, at("2026-03-03T08:31:00Z"), 0), ["morning"], "next day: due again");
  assert.deepEqual(dueRoutines(cfg, undefined, at("2026-03-02T00:10:00Z"), 0), []);
});

test("routines: the schedule follows local time, not UTC", () => {
  const cfg = routineConfig(seedStore()), t = at("2026-03-02T01:30:00Z");                 // 08:30 in Jakarta (UTC+7, offset -420), 01:30 in UTC, 20:30 the day before in New York (offset 300)
  assert.deepEqual(localClock(t, -420), { date: "2026-03-02", minutes: 510 });
  assert.deepEqual(dueRoutines(cfg, {}, t, -420), ["morning"]); assert.deepEqual(dueRoutines(cfg, {}, t, 0), []);
  assert.deepEqual(localClock(t, 300).date, "2026-03-01"); assert.deepEqual(dueRoutines(cfg, {}, t, 300), ROUTINE_IDS, "evening of the previous local day");
  assert.deepEqual(dueRoutines(cfg, { morning: "2026-03-01" }, t, -420), ["morning"], "yesterday's run does not count for today");
});

test("routines: a server that starts late catches up once, and missed days are not made up", () => {
  const s = seedStore(), late = at("2026-03-05T18:00:00Z");
  assert.deepEqual(dueRoutines(routineConfig(s), s.routineRuns, late, 0), ROUTINE_IDS);
  for (const id of ROUTINE_IDS) assert.ok(runRoutine(s, id, { nowMs: late, tzOffsetMin: 0 }).ran);
  assert.deepEqual(dueRoutines(routineConfig(s), s.routineRuns, late + 60000, 0), [], "caught up: nothing left today");
  assert.equal((s.events ?? []).filter((e) => e.type === "routine.completed").length, 4, "one run each, not one per missed day");
  assert.deepEqual(s.routineRuns, { morning: "2026-03-05", followup: "2026-03-05", freight: "2026-03-05", eod: "2026-03-05" });
});

test("routines: idempotent per day; running again never duplicates a proposal", () => {
  const s = withQuietBuyers(5), now = at(`${s.today}T12:00:00Z`);
  const first = runRoutine(s, "followup", { nowMs: now, tzOffsetMin: 0 }); assert.ok(first.ran); assert.equal(first.proposals, FOLLOWUP_BATCH, "a small batch, not everyone");
  const again = runRoutine(s, "followup", { nowMs: now + 3600000, tzOffsetMin: 0 }); assert.ok(!again.ran); assert.equal(again.proposals, 0); assert.equal(s.proposals.length, FOLLOWUP_BATCH);
  const forced = runRoutine(s, "followup", { nowMs: now, tzOffsetMin: 0, force: true }); assert.ok(forced.ran);
  const buyers = s.proposals.map((p) => (p.action.data as { buyerId: string }).buyerId); assert.equal(new Set(buyers).size, buyers.length, "no buyer gets two pending follow-ups");
  runRoutine(s, "followup", { nowMs: now, tzOffsetMin: 0, force: true }); runRoutine(s, "followup", { nowMs: now, tzOffsetMin: 0, force: true });
  const all = s.proposals.map((p) => (p.action.data as { buyerId: string }).buyerId); assert.equal(new Set(all).size, all.length); assert.ok(all.length <= 5);
  assert.ok(s.proposals.every((p) => p.status === "pending"), "nothing is decided by a routine");
});

test("routines: they only notice and propose; never a hard-blocked or auto-tier proposal, never a decision", () => {
  const s = withQuietBuyers(4), now = at(`${s.today}T18:00:00Z`), orders = JSON.stringify(s.orders), invoices = JSON.stringify(s.invoices), inquiries = JSON.stringify(s.inquiries), suppliers = JSON.stringify(s.suppliers);
  for (const id of ROUTINE_IDS) runRoutine(s, id, { nowMs: now, tzOffsetMin: 0 });
  assert.ok(s.proposals.length > 0); for (const p of s.proposals) { assert.equal(tierOf(p.action.type), "approval", p.action.type); assert.equal(p.status, "pending"); }
  assert.equal(JSON.stringify(s.orders), orders); assert.equal(JSON.stringify(s.invoices), invoices); assert.equal(JSON.stringify(s.inquiries), inquiries); assert.equal(JSON.stringify(s.suppliers), suppliers);
  const runs = s.audit.filter((a) => a.event === "routine.run"); assert.deepEqual(runs.map((a) => a.actor), ["Orchestrator", "Follow-up agent", "Logistics agent", "Orchestrator"]);
  assert.ok(!s.audit.some((a) => a.event === "policy.violation")); assert.ok(auditIntact(s));
  const ev = (s.events ?? []).filter((e) => e.type === "routine.completed"); assert.equal(ev.length, 4); for (const e of ev) assert.ok(e.notices.length >= 1);
  assert.match(ev[0].notices[0], /^Morning briefing ready: \d+ item\(s\), \d+ urgent/); assert.match(ev[3].notices[0], /^End of day: \d+ event\(s\) recorded, \d+ proposal\(s\) waiting for you, 0 decided today\.$/);
  assert.ok(!JSON.stringify(ev).match(/USD|\$\s?\d/), "routine notices carry counts, not amounts");
});

test("routines: freight check names lanes without a recent quote; a fresh quote clears it", () => {
  const s = seedStore(), now = at(`${s.today}T15:00:00Z`);
  const a = runRoutine(s, "freight", { nowMs: now, tzOffsetMin: 0 }); assert.match(a.summary, /^No freight quote stored for Hamburg 20ft \(SH-01\)/);
  (s.freightRates ??= []).push({ id: "FR-1", lane: "Hamburg", container: "20ft", usd: 1000, quotedOn: s.today, source: "owner" });
  assert.equal(runRoutine(s, "freight", { nowMs: now, tzOffsetMin: 0, force: true }).summary, "Freight check: every lane with an open shipment has a recent quote.");
  s.freightRates[0].quotedOn = new Date(Date.parse(s.today) - 40 * 86400000).toISOString().slice(0, 10);
  assert.match(runRoutine(s, "freight", { nowMs: now, tzOffsetMin: 0, force: true }).summary, /^Freight quote is out of date for Hamburg 20ft/);
});

test("routines: a demo run is marked everywhere and does not use up the day's real run; in the Office it is a bubble at the agent's desk", () => {
  const s = seedStore(), now = at(`${s.today}T09:00:00Z`);
  const d = runRoutine(s, "morning", { nowMs: now, tzOffsetMin: 0, demo: true }); assert.ok(d.ran && d.demo); assert.match(d.summary, /^\[Demo run\] Morning briefing ready/);
  assert.equal(s.routineRuns, undefined); assert.match(s.audit[s.audit.length - 1].detail, /^morning \(demo run\): \[Demo run\]/);
  assert.deepEqual(dueRoutines(routineConfig(s), s.routineRuns, now, 0), ["morning"], "the real run still happens");
  const e = officeView(s).events.at(-1)!; assert.equal(e.data.demo, true); assert.equal(e.data.routine, "morning");
  const scene = directivesForEvent(e); assert.equal(scene.length, 1); assert.deepEqual({ kind: scene[0].kind, actor: (scene[0] as { actor: string }).actor }, { kind: "say", actor: "orchestrator" });
  assert.match((scene[0] as { text: string }).text, /^\[Demo run\] Morning briefing ready/);
  const f = runRoutine(s, "followup", { nowMs: now, tzOffsetMin: 0, demo: true }); assert.equal(directivesForEvent(officeView(s).events.at(-1)!)[0].kind, "say"); assert.ok(f.ran);
});

test("routines: one that fails never blocks the others", () => {
  const seen: string[] = [], rows = runSafely(ROUTINE_IDS, (id) => { if (id === "followup") throw new Error("boom"); seen.push(id); return id.length; });
  assert.deepEqual(seen, ["morning", "freight", "eod"]); assert.deepEqual(rows.map((r) => r.ok), [true, false, true, true]); assert.equal(rows[1].error, "boom");
  assert.throws(() => runRoutine(seedStore(), "nope" as never));
});
