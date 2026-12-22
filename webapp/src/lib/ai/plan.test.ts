import { TEST_DIR } from "../content/test-env";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { planArgs, planCall, planEnv, planUsage, planPaused, clearPlanPause, resetIn, PlanError } from "./plan";
import { aiConfig, aiJson, obj, str, routingTable, resetAiCache, resetAiLog, aiLog } from "./gateway";
import { askImages, mediaEndpoint } from "./media";

// A stand-in for the plan's command-line app: records what it was given and answers as told in FAKE (a file, since the environment is filtered).
const FAKE = path.join(TEST_DIR, "fake.json"), SEEN = path.join(TEST_DIR, "seen.jsonl"), APP = path.join(TEST_DIR, "app.mjs");
fs.writeFileSync(APP, `#!/usr/bin/env node
import fs from "node:fs"; let input = ""; for await (const c of process.stdin) input += c;
fs.appendFileSync(${JSON.stringify(SEEN)}, JSON.stringify({ args: process.argv.slice(2), env: Object.keys(process.env), cwd: process.cwd(), input }) + "\\n");
const f = JSON.parse(fs.readFileSync(${JSON.stringify(FAKE)}, "utf8")); if (f.wait) await new Promise((r) => setTimeout(r, f.wait));
if (f.stderr) { process.stderr.write(f.stderr); process.exit(1); }
const res = { type: "result", is_error: !!f.error, result: f.error ?? f.text, structured_output: f.json, total_cost_usd: 0.01, modelUsage: { "model-x": { inputTokens: 10, cacheReadInputTokens: 5, outputTokens: 7, webSearchRequests: f.searches ?? 0 } } };
if (process.argv.includes("stream-json")) console.log(JSON.stringify({ type: "system" })); console.log(JSON.stringify(res));`, { mode: 0o755 });
const answer = (f: object) => fs.writeFileSync(FAKE, JSON.stringify(f)), seen = () => fs.readFileSync(SEEN, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as { args: string[]; env: string[]; cwd: string; input: string });
process.env.AI_PLAN_COMMAND = APP; process.env.AI_PROVIDER = "plan"; process.env.ANTHROPIC_API_KEY = "sk-should-never-be-used"; process.env.TELEGRAM_LEADS_BOT_TOKEN = "secret"; process.env.CONTACT_KEY = "a-very-long-contact-key";
beforeEach(() => { clearPlanPause(); resetAiCache(); resetAiLog(); fs.writeFileSync(SEEN, ""); });
const ask = (user: string) => aiJson<{ a: string }>("t", { system: "S", user, validate: obj<{ a: string }>({ a: str() }), fallback: { a: "rules" }, role: "reader" });

test("plan: a gateway call runs the app without tools, in an empty folder, with the prompt on stdin and no key or bot token in its environment", async () => {
  answer({ text: '{"a":"yes"}' });
  const r = await ask("buyer text"); assert.deepEqual([r.value.a, r.usedModel], ["yes", true]);
  const c = seen()[0], at = (f: string) => c.args[c.args.indexOf(f) + 1];
  assert.equal(at("--tools"), ""); assert.equal(at("--model"), "haiku"); assert.equal(at("--system-prompt"), "S"); assert.equal(c.input, "buyer text"); assert.ok(!c.args.includes("buyer text"), "buyer text is not visible in the process list");
  for (const k of ["ANTHROPIC_API_KEY", "TELEGRAM_LEADS_BOT_TOKEN", "CONTACT_KEY", "AI_PROVIDER"]) assert.ok(!c.env.includes(k), `${k} must not reach the app`);
  assert.ok(c.args.includes("--safe-mode") && !c.args.includes("--bare"), "bare mode would ignore the plan's login"); assert.ok(!c.cwd.includes("Agentic-Enterprise"));
  assert.ok(!Object.keys(planEnv({ ANTHROPIC_API_KEY: "x", PATH: "/bin" })).includes("ANTHROPIC_API_KEY"));
  assert.equal(aiLog()[0].costUsd, 0, "part of the plan, not a bill"); assert.ok(planUsage().listUsd > 0, "what it would have cost at list price is kept");
});

test("plan: the same question is asked once; a refused call falls back to the rules", async () => {
  answer({ text: '{"a":"one"}' }); await ask("same"); await ask("same"); assert.equal(seen().length, 1, "the second answer comes from memory");
  answer({ error: "Overloaded" }); const r = await ask("other"); assert.deepEqual([r.value.a, r.usedModel], ["rules", false]); assert.equal(planPaused(), null, "a passing failure does not pause the plan");
});

test("plan: at the usage limit every call stops until it resets, once, without hammering; a backup endpoint takes over", async () => {
  answer({ error: "You've hit your session limit · resets 3:45pm" });
  const r = await ask("x1"); assert.equal(r.value.a, "rules"); assert.match(r.error!, /session limit/); assert.equal(seen().length, 1, "no retry against a limit"); assert.ok(planPaused());
  await ask("x2"); await ask("x3"); assert.equal(seen().length, 1, "nothing is sent while paused");
  assert.equal(resetIn("resets 3:45pm", new Date(2026, 11, 1, 14, 0)), 105 * 60000); assert.equal(resetIn("resets 2am", new Date(2026, 11, 1, 23, 0)), 3 * 3600000); assert.equal(resetIn("no time given"), 3600000);
  const cfg = aiConfig({ AI_PROVIDER: "plan", AI_BASE_URL: "http://backup.test/v1", AI_MODEL: "free-model" })!; assert.equal(cfg.backup?.model, "free-model");
  const real = globalThis.fetch; let url = ""; globalThis.fetch = (async (u: string) => { url = u; return new Response(JSON.stringify({ choices: [{ message: { content: '{"a":"backup"}' } }] })); }) as never;
  try { const b = await aiJson("t", { system: "S", user: "x4", validate: obj<{ a: string }>({ a: str() }), fallback: { a: "rules" }, cfg }); assert.equal(b.value.a, "backup"); assert.match(url, /backup\.test/); } finally { globalThis.fetch = real; }
});

test("plan: daily caps, not installed, not signed in and too old are said plainly", async () => {
  answer({ text: "{}" }); process.env.AI_PLAN_DAILY_SEARCHES = "0";
  await assert.rejects(planCall({ role: "researcher", system: "", user: "x", search: true }), (e: PlanError) => e.kind === "limit" && /cap of 0 web researches/.test(e.message)); delete process.env.AI_PLAN_DAILY_SEARCHES;
  process.env.AI_PLAN_DAILY_CALLS = String(planUsage().calls); await assert.rejects(planCall({ role: "reader", system: "", user: "x" }), /today's cap/); delete process.env.AI_PLAN_DAILY_CALLS;
  answer({ error: "Not logged in · Please run /login" }); await assert.rejects(planCall({ role: "reader", system: "", user: "x" }), (e: PlanError) => e.kind === "setup" && /not signed in/.test(e.message)); clearPlanPause();
  answer({ stderr: "error: unknown option '--safe-mode'" }); await assert.rejects(planCall({ role: "reader", system: "", user: "x" }), /too old/);
  process.env.AI_PLAN_COMMAND = "/nowhere/app"; await assert.rejects(planCall({ role: "reader", system: "", user: "x" }), /not installed/); process.env.AI_PLAN_COMMAND = APP;
  answer({ text: "{}", wait: 3000 }); await assert.rejects(planCall({ role: "reader", system: "", user: "x", timeoutMs: 300 }), /no answer within/);
});

test("plan: only the researcher may search; pictures go as pictures; roles can sit with another provider", async () => {
  assert.equal(planArgs({ role: "writer", system: "", user: "" }).includes("WebSearch"), false);
  const s = planArgs({ role: "researcher", system: "", user: "", search: true }); assert.equal(s[s.indexOf("--tools") + 1], "WebSearch"); assert.equal(s[s.indexOf("--allowedTools") + 1], "WebSearch");
  answer({ text: 'Here: {"ok": true}' }); const r = await askImages("content.look", "sys", [Buffer.from("img")], "look"); assert.deepEqual(r, { ok: true, json: { ok: true } }); assert.match(seen().at(-1)!.input, /"type":"image"/);
  assert.equal(mediaEndpoint("listener", { AI_PROVIDER: "plan" }), null, "voice notes still need a speech model");
  const t = routingTable(aiConfig({ AI_PROVIDER: "plan", AI_BASE_URL_REVIEWER: "https://other.test/v1", AI_MODEL_REVIEWER: "m2" })); assert.deepEqual(t.map((x) => x.provider), ["your plan", "your plan", "other.test", "your plan"]);
  assert.equal(aiConfig({}), null, "nothing set: still offline"); assert.equal(aiConfig({ AI_BASE_URL: "http://x", AI_MODEL: "m" })?.baseUrl, "http://x", "without AI_PROVIDER=plan nothing changes");
});
