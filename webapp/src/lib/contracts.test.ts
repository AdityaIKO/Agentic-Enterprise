import "./content/test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import * as C from "./contracts";
import { TIERS, tierOf } from "./tiers";
import { BRIEFS, briefOf } from "./agents/briefs";
import { GOALS } from "./agents/goal-defs";
import { measure } from "./agents/goals";
import { syncLeads } from "./agents/registry";
import { load, transact } from "./store";

// Contract tests: a change that breaks a shared contract fails CI here. See CONTRACTS.md.
const ROOT = path.resolve(__dirname, "../..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8");
const srcFiles = (dir = "src"): string[] => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((d) => d.isDirectory() ? srcFiles(`${dir}/${d.name}`) : /\.(ts|tsx)$/.test(d.name) && !/\.test\.ts$/.test(d.name) ? [`${dir}/${d.name}`] : []);
const FILES = srcFiles();

test("1 Lead ID: one ID per lead, LEAD-0001 style, unique; inquiries and orders carry it", () => {
  transact((s) => { syncLeads(s); });
  const s = load(), recs = s.leadRecords ?? {}, ids = Object.keys(recs);
  assert.ok(ids.length > 0, "the seed data has leads");
  for (const id of ids) assert.match(id, C.LEAD_ID);
  assert.equal(new Set(ids).size, ids.length);
  for (const o of s.orders) if (o.leadId) assert.ok(recs[o.leadId], `${o.id} points at a lead that exists`);
  for (const i of s.inquiries) if (i.leadId) assert.ok(recs[i.leadId], `${i.id} points at a lead that exists`);
});

test("2 Proposals: frozen action types keep their tier; approval types have an executor or are record-only; unknown types need approval", () => {
  for (const a of C.ACTIONS_APPROVAL) assert.equal(tierOf(a), "approval", a);
  for (const a of C.ACTIONS_HARD_BLOCK) assert.equal(tierOf(a), "hard_block", a);
  assert.equal(tierOf("something_new_and_unlisted"), "approval", "the safe default");
  const gov = read("src/lib/governance.ts"), cases = new Set([...gov.matchAll(/case "([a-z_]+)"/g)].map((m) => m[1]));
  for (const a of TIERS.approval) assert.ok(cases.has(a) || C.RECORD_ONLY.includes(a), `${a}: add a case in governance.ts or list it in RECORD_ONLY`);
  // every literal action type passed to propose() is a listed approval type
  const used = new Set<string>();
  for (const f of FILES) { const t = read(f); for (const m of t.matchAll(/propose\(\s*s\w*\s*,\s*\{[\s\S]{0,1500}?action:\s*\{\s*type:\s*"([a-z_]+)"/g)) used.add(m[1]); }
  assert.ok(used.size >= 5, "found the propose() calls");
  for (const a of used) assert.ok(TIERS.approval.includes(a), `${a} is proposed but not in the approval list (tiers.ts)`);
});

test("3 Events: frozen event types still exist; every name is domain.verb in lower case", () => {
  const bus = read("src/lib/agents/bus.ts"), line = bus.match(/export type EventType = ([^;]+);/)![1], types = [...line.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  for (const e of C.EVENTS) assert.ok(types.includes(e), `${e} was removed or renamed`);
  for (const e of types) assert.match(e, C.EVENT_NAME, e);
});

test("4 Briefs and goals: every brief has a goal; every measure is computed; every proposing agent has a brief", () => {
  for (const b of BRIEFS) {
    assert.ok(GOALS[b.id], `${b.id} has no goal`);
    assert.ok(b.job && b.gets && b.always.length && b.never.length, `${b.id}: job, inputs, always and never`);
    for (const m of GOALS[b.id].measures) { const r = measure(load(), m, b.names); assert.ok(r.label && !/unknown measure/i.test(r.label), `${b.id}: measure ${m} is not computed in goals.ts`); }
  }
  const agents = new Set<string>();
  for (const f of FILES) {
    const t = read(f);
    for (const m of t.matchAll(/propose\(\s*s\w*\s*,\s*\{\s*agent:\s*"([^"]+)"/g)) agents.add(m[1]);
    if (/propose\(\s*s\w*\s*,\s*\{\s*agent:\s*AGENT\b/.test(t)) { const a = t.match(/export const AGENT = "([^"]+)"/); if (a) agents.add(a[1]); }
  }
  assert.ok(agents.size >= 3, "found the proposing agents");
  for (const a of agents) assert.ok(briefOf(a), `"${a}" proposes but has no brief (agents/briefs.ts)`);
});

test("5 The store: required keys never change; added keys are optional; private data stays out of git", () => {
  const m = read("src/lib/types.ts").match(/export interface Store \{([\s\S]*?)\n\}/)![1];
  const keys = [...m.matchAll(/^\s{2}(\w+)(\??):/gm)], req = keys.filter((k) => !k[2]).map((k) => k[1]), all = keys.map((k) => k[1]);
  assert.deepEqual([...req].sort(), [...C.STORE_REQUIRED].sort(), "a required store key was added, removed or renamed: new fields must be optional");
  for (const k of C.STORE_OPTIONAL) assert.ok(all.includes(k), `store key ${k} was removed or renamed`);
  const ignore = fs.readFileSync(path.join(ROOT, "..", ".gitignore"), "utf8") + (fs.existsSync(path.join(ROOT, ".gitignore")) ? fs.readFileSync(path.join(ROOT, ".gitignore"), "utf8") : "");
  assert.match(ignore, /(^|\n)\s*(webapp\/)?data\/?/m, "the data folder is git-ignored"); assert.match(ignore, /\.env/);
});

test("6 Models: only the gateway talks to model endpoints; every model call carries the agent's brief and a schema", () => {
  for (const f of FILES) {
    if (C.MODEL_TRANSPORT_FILES.includes(f)) continue;
    assert.ok(!/chat\/completions|audio\/transcriptions|api\.openai\.com|\/v1\/messages\b|generativelanguage\.googleapis/.test(read(f)), `${f} calls a model endpoint directly: go through ai/gateway.ts`);
  }
  let calls = 0;
  for (const f of FILES) {
    const t = read(f); if (f === "src/lib/ai/gateway.ts") continue;
    for (const m of t.matchAll(/aiJson<[^>]*>\(([\s\S]{0,2500})/g)) { calls++; const call = m[1].split(/aiJson</)[0]; assert.match(call, /withBrief\(/, `${f}: a model call without the agent's brief`); assert.match(call, /validate:/, `${f}: a model call without a schema`); }
  }
  assert.ok(calls >= 8, "found the model calls");
});
