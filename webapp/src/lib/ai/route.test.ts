import { TEST_DIR } from "../content/test-env";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { levelFor, questionLevel, savingNow, STEPS } from "./route";
import { memoryKey, recall, remember } from "./memory";
import { tally, usageByWork } from "./meter";
import { aiJson, obj, str, resetAiCache, resetAiLog } from "./gateway";
import { clearPlanPause, planEnv, type PlanLimits } from "./plan";
import { seedStore } from "../seed";
import { load, transactAsync } from "../store";
import { logLeadMessage } from "../agents/leadin";
import { assistReply } from "../leads/assist";
import { ruleRead, talkLevel, thinkThrough } from "../leads/think";
import { reviewCaption } from "../agents/linguist";
import type { BuyerProfile } from "../types";

// A stand-in for the plan's app: every model answers with the next line of its own list (a file, since the environment is filtered) and notes that it was asked.
const FAKE = path.join(TEST_DIR, "answers.json"), SEEN = path.join(TEST_DIR, "asked.jsonl"), APP = path.join(TEST_DIR, "route-app.mjs");
fs.writeFileSync(APP, `#!/usr/bin/env node
import fs from "node:fs"; let input = ""; for await (const c of process.stdin) input += c; const a = process.argv, model = a[a.indexOf("--model") + 1];
fs.appendFileSync(${JSON.stringify(SEEN)}, JSON.stringify({ model, effort: a[a.indexOf("--effort") + 1], input }) + "\\n");
const all = JSON.parse(fs.readFileSync(${JSON.stringify(FAKE)}, "utf8")), list = all[model] ?? [], x = list.length > 1 ? list.shift() : list[0]; fs.writeFileSync(${JSON.stringify(FAKE)}, JSON.stringify(all));
console.log(JSON.stringify({ type: "result", is_error: false, result: JSON.stringify(x ?? {}), total_cost_usd: 0.02, modelUsage: { [model]: { inputTokens: 100, outputTokens: 20 } } }));`, { mode: 0o755 });
const answers = (x: Record<string, unknown[]>) => fs.writeFileSync(FAKE, JSON.stringify(x)), asked = () => fs.readFileSync(SEEN, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as { model: string; effort: string; input: string });
process.env.CONTACT_KEY = "a-very-long-contact-key"; process.env.AI_PLAN_COMMAND = APP; process.env.AI_PROVIDER = "plan";
beforeEach(() => { clearPlanPause(); resetAiCache(); resetAiLog(); fs.writeFileSync(SEEN, ""); answers({}); });

const H = 3600000, now = Date.parse("2026-12-01T10:00:00Z"), win = (used: number, inMs: number) => ({ used, resetsAt: new Date(now + inMs).toISOString() });
const limits = (five: [number, number], week: [number, number]): PlanLimits => ({ at: "", fiveHour: win(...five), week: win(...week) });

test("saving starts when the 5 hours fill up early or the week runs ahead of its days, and never without a report from the app", () => {
  assert.equal(savingNow(null, now), false); assert.equal(savingNow(limits([0.3, 3 * H], [0.2, 100 * H]), now), false);
  assert.equal(savingNow(limits([0.7, 3 * H], [0.2, 100 * H]), now), true); assert.equal(savingNow(limits([0.7, 0.5 * H], [0.2, 100 * H]), now), false, "it starts again in half an hour: no need");
  assert.equal(savingNow(limits([0.1, 3 * H], [0.6, 120 * H]), now), true, "60% used after two days of seven"); assert.equal(savingNow(limits([0.1, 3 * H], [0.6, 60 * H]), now), false, "60% used after four and a half days");
  process.env.AI_PLAN_SAVING = "off"; assert.equal(savingNow(limits([0.7, 3 * H], [0.2, 100 * H]), now), false); delete process.env.AI_PLAN_SAVING;
});

test("levels: a repeat goes one level up, saving takes hard work one level down, the owner's own questions stay as they are", () => {
  assert.deepEqual([levelFor("easy", 0, { saving: false }), levelFor("easy", 1, { saving: false }), levelFor("normal", 1, { saving: false }), levelFor("hard", 1, { saving: false })], ["easy", "normal", "hard", "hard"]);
  assert.equal(levelFor("hard", 0, { saving: true }), "normal"); assert.equal(levelFor("hard", 0, { saving: true, owner: true }), "hard"); assert.equal(levelFor("hard", 1, { saving: true }), "hard"); assert.equal(levelFor("easy", 0, { saving: true }), "easy");
});

test("questions on the first page: a look at the data is easy, a reason, advice or a plan is not", () => {
  for (const q of ["Which buyers wait for an answer?", "Show me the unpaid invoices", "Look for new buyers", "Siapa yang belum dibalas?"]) assert.equal(questionLevel(q), "easy", q);
  for (const q of ["What should I do first?", "Why is the order late?", "Bagaimana cara menaikkan penjualan?", "Who waits? And what is unpaid?", "x ".repeat(100)]) assert.equal(questionLevel(q), "normal", q);
});

test("an answer that breaks the schema is asked again of the next model up, and the use is counted by kind of work", async () => {
  answers({ haiku: [{ wrong: 1 }], sonnet: [{ a: "good" }] });
  const r = await aiJson<{ a: string }>("rfq.extract", { system: "S", user: "u1", validate: obj<{ a: string }>({ a: str() }), fallback: { a: "rules" }, level: "easy" });
  assert.equal(r.value.a, "good"); assert.deepEqual(asked().map((x) => [x.model, x.effort]), [["haiku", STEPS.easy.effort], ["sonnet", STEPS.normal.effort]]);
  const u = usageByWork(7); assert.equal(u.rows[0].work, "Reading an inquiry"); assert.deepEqual([u.rows[0].calls, u.rows[0].tokens, u.rows[0].models[0]], [1, 120, "sonnet"]);
});

test("the usage table: shares by weight, only the asked days, old days dropped", () => {
  const f = path.join(TEST_DIR, "ai-usage.json"); fs.rmSync(f, { force: true }); const call = (task: string, planUsd: number, ok = true) => ({ t: "", task, model: "m", ok, usedFallback: !ok, ms: 1, tokensIn: 10, tokensOut: 5, costUsd: 0, planUsd });
  const at = (d: number) => new Date(2026, 10, d, 12); tally(call("prospect.research", 0.3), at(20)); tally(call("leads.reply", 0.1), at(20)); tally(call("leads.reply", 0, false), at(20)); tally(call("rfq.extract", 9), at(2));
  const u = usageByWork(7, at(20)); assert.equal(u.calls, 3); assert.deepEqual(u.rows.map((r) => [r.work, +r.share.toFixed(2), r.failed]), [["Looking for buyers on the web", 0.75, 0], ["Drafting a reply", 0.25, 1]]);
  for (let i = 0; i < 40; i++) tally(call("t", 0), new Date(2027, 0, 1 + i, 12)); assert.equal(Object.keys(JSON.parse(fs.readFileSync(f, "utf8"))).length, 35);
});

test("the memory: same question, same answer; it forgets after its days and survives a damaged file", () => {
  const k = memoryKey("a", "b"); assert.notEqual(k, memoryKey("ab")); assert.equal(recall(k), undefined); remember(k, { x: 1 }); assert.deepEqual(recall(k), { x: 1 });
  assert.equal(recall(k, 180, Date.now() + 181 * 24 * H), undefined); fs.writeFileSync(path.join(TEST_DIR, "ai-memory.json"), "{broken"); assert.equal(recall(k), undefined); remember(k, 2); assert.equal(recall(k), 2);
});

test("a caption checked once is not paid for again; a changed word is", async () => {
  const good = { adequacy: 5, fluency: 5, backTranslation: "x", issues: [] }, s = seedStore().settings, src = "Coconut shisha charcoal from Indonesia.", id = "Arang shisha kelapa dari Indonesia."; answers({ sonnet: [good] });
  const a = await reviewCaption(id, "id", src, null, s), b = await reviewCaption(id, "id", src, null, s); assert.equal(asked().length, 1); assert.deepEqual([b.status, b.llm?.fluency], [a.status, 5]);
  await reviewCaption(`${id} Kirim 40ft.`, "id", src, null, s); assert.ok(asked().length > 1);
});

const buyer = async (phone: string, ...texts: string[]) => { let id = ""; for (const [i, t] of texts.entries()) { const r = await transactAsync((s) => logLeadMessage(s, phone, t, { at: `2026-11-20T1${i}:00:00Z` })); if ("buyer" in r && r.buyer) id = r.buyer.id; } return load().buyers![id]; };
test("how hard a talk is: a first plain message needs no model, a price fight or a doubt gets the strongest", async () => {
  const lv = (b: BuyerProfile) => talkLevel(b, ruleRead(b, [])), first = await buyer("+90 532 000 1001", "Hello, I want 25 tons coconut shisha charcoal, 25mm cubes, to Mersin."); fs.writeFileSync(SEEN, "");
  assert.equal(lv(first), "easy"); await thinkThrough(first, []); assert.equal(asked().length, 0, "the rules read it");
  assert.equal(lv(await buyer("+90 532 000 1002", "Hello, 25 tons to Mersin", "Price too high, my supplier gives 900 USD")), "hard"); assert.equal(lv(await buyer("+90 532 000 1003", "ok", "yes", "good", "fine", "and?")), "hard", "a long talk");
  for (const t of ["Is your company real? I was cheated before by an Indonesian supplier", "Я получал плохой уголь раньше, как гарантируете качество?"]) assert.equal(lv(await buyer(`+90 532 000 2${t.length}0`, t)), "hard", t);
});

test("a reply that breaks a rule gets a second try by the stronger model instead of leaving the owner with nothing", async () => {
  const v = (draft: string) => ({ lang: "English", english: "He asks for a price", draft, meaning: draft, decide: [] }), b = await buyer("+90 532 000 1009", "Hello, what is your price for 25 tons coconut charcoal?"), s = seedStore().settings; resetAiCache(); fs.writeFileSync(SEEN, "");
  answers({ sonnet: [v("Hello, the price is 950 USD per ton.")], opus: [v("Hello, thank you. The price is [USD ... per ton FOB]. Which size do you need?")] });
  const r = await assistReply(b, s); assert.ok(r.ok, r.note); assert.doesNotMatch(r.draft!, /950/); assert.deepEqual(asked().map((x) => x.model), ["sonnet", "opus"]); assert.match(asked()[1].input, /cannot be used: .*nobody gave/);
  resetAiCache(); fs.writeFileSync(SEEN, ""); answers({ sonnet: [v("The price is 950 USD.")], opus: [v("The price is 940 USD.")] }); const bad = await assistReply(b, s); assert.equal(bad.ok, false); assert.match(bad.note!, /held back/); assert.equal(asked().length, 2, "two tries, not more");
});

test("the plan's app stores no prompt for a single question, and only for minutes during a web search", () => {
  const one = planEnv({ PATH: "/bin" }), web = planEnv({ PATH: "/bin" }, true); assert.equal(one.DISABLE_PROMPT_CACHING, "1"); assert.equal(one.FORCE_PROMPT_CACHING_5M, undefined); assert.equal(web.FORCE_PROMPT_CACHING_5M, "1"); assert.equal(web.DISABLE_PROMPT_CACHING, undefined);
});
