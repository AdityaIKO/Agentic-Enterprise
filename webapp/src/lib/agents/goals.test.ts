import "../content/test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import { load, transact, propose } from "../store";
import { decide } from "../governance";
import { recordFeedback } from "../feedback";
import { BRIEFS, briefText } from "./briefs";
import { GOALS, measure, scorecards } from "./goals";
import { briefing } from "./briefing";

test("every agent with a brief has a goal, a priority and at least one measure; every measure is known", () => {
  for (const b of BRIEFS) {
    const g = GOALS[b.id]; assert.ok(g, b.id); assert.ok(g.goal && g.priority && g.measures.length, b.id);
    for (const m of g.measures) assert.notEqual(measure(load(), m, b.names).shown, "unknown measure", `${b.id}: ${m}`);
  }
});

test("the goal is in the agent's brief, so every model call knows what it works toward", () => {
  const t = briefText("Quote agent", { agentRules: [], feedback: [] });
  assert.match(t, /Your goal: Win orders at the best margin above the floor\./);
  assert.match(t, /When goals pull apart: The floor beats winning the order\./);
  assert.match(t, /You propose; the owner decides/);
});

test("too little data says so instead of showing a number", () => {
  const sc = measure({ ...load(), feedback: [] }, "sent_as_is", ["Reply assistant"]);
  assert.equal(sc.status, "no_data"); assert.equal(sc.value, null); assert.match(sc.shown, /not enough data yet \(0 of 5\)/);
  const ev = measure(load(), "eval_reading", ["Lead reader"]);
  assert.ok(ev.status === "no_data" || ev.value !== null);
});

test("measures follow the owner's decisions and feedback", () => {
  transact((s) => { for (let i = 0; i < 4; i++) recordFeedback(s, { agent: "Reply assistant", kind: "sent_as_is", after: "x" }); for (let i = 0; i < 6; i++) recordFeedback(s, { agent: "Reply assistant", kind: "sent_diff", before: "a b c d", after: "a b x y", similarity: 0.33 }); });
  const r = measure(load(), "sent_as_is", ["Reply assistant"]);
  assert.equal(r.value, 0.4); assert.equal(r.status, "watch"); assert.match(r.shown, /40% \(4 of 10\)/);
  assert.equal(measure(load(), "words_kept", ["Reply assistant"]).status, "off");
  for (let i = 0; i < 5; i++) { const p = transact((s) => propose(s, { agent: "Marketing agent", level: 2, title: "t", summary: "s", detail: "d", action: { type: "publish_content", data: {} } })); transact((s) => decide(s, p.id, i < 4 ? "approved" : "rejected", "owner", { reason: { code: "tone" } })); }
  const a = measure(load(), "approval", ["Marketing agent"]); assert.equal(a.value, 0.8); assert.equal(a.status, "ok");
});

test("an agent off its goal shows up in the briefing, and the scorecard takes the worst measure", () => {
  const c = scorecards(load(), BRIEFS).find((x) => x.id === "reply")!;
  assert.equal(c.status, "off");
  assert.ok(briefing(load()).some((i) => i.agent === "Reply assistant" && /Off its goal/.test(i.text)));
});

test("floor breaches and overdue invoices count from the orders and invoices", () => {
  const s = load();
  const fb = measure(s, "floor_breaches", ["Sales agent"]); assert.equal(fb.target, "0"); assert.equal(fb.status, fb.value === 0 ? "ok" : "off");
  const od = measure(s, "overdue", ["Finance agent"]); assert.equal(typeof od.value, "number");
});
