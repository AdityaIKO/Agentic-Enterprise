// AI gateway: the only place that talks to a language model.
// - Provider-agnostic: any OpenAI-compatible chat endpoint (local Ollama, free cloud tiers, paid APIs), or the owner's own subscription
//   (AI_PROVIDER=plan, see plan.ts). Nothing configured = offline mode. With both, the plan answers and the endpoint is the backup.
// - Typed output: every call asks for JSON, validates it against a schema, retries once, then falls back to the rule-based result.
// - Every call is logged (task, model, latency, tokens, estimated cost) so cost per task and error rate can be measured.
// Agents never trust model output for numbers, prices or claims: callers validate and the guards (guard.ts, quote floor) have the last word.

import crypto from "node:crypto";
import { planCall, planOn, planPaused, PLAN_MODELS, PLAN_URL, type Effort } from "./plan";
import { jobOf, jobStart } from "../command/jobs";
import { levelFor, STEPS, type Level } from "./route";
import { tally } from "./meter";

export type AiRole = "reader" | "writer" | "reviewer" | "thinker";
export const AI_ROLES: AiRole[] = ["reader", "writer", "reviewer", "thinker"];
/** What each role is for. A role without its own settings uses the default model (AI_MODEL). */
export const ROLE_JOB: Record<AiRole, string> = {
  reader: "easy work: reads buyer and forwarder messages in any language, answers simple questions of yours",
  writer: "normal work: letters, replies and revisions in the buyer's language, checks of translations and letters",
  reviewer: "translates the first WhatsApp reply back, so a mistake shows; best a different model than the writer",
  thinker: "hard work: price fights, doubts, long talks, and what is behind a system problem",
};
export interface RoleEndpoint { model: string; baseUrl: string; apiKey: string; priceInPerM: number; priceOutPerM: number }
export interface AiConfig { baseUrl: string; apiKey: string; model: string; reviewModel: string; priceInPerM: number; priceOutPerM: number; timeoutMs: number; roles?: Partial<Record<AiRole, RoleEndpoint>>; backup?: AiConfig }
export interface AiCall { t: string; task: string; role?: AiRole; model: string; ok: boolean; usedFallback: boolean; ms: number; tokensIn: number; tokensOut: number; costUsd: number; planUsd?: number /* on the plan: what the call would cost at list price, a fair measure of how much of the limit it uses */; error?: string }

/** Settings from the environment. AI_BASE_URL + AI_MODEL are the default for every role. Each role can have its own model, and its own provider:
 *  AI_MODEL_READER, AI_MODEL_WRITER, AI_MODEL_REVIEWER (or the older AI_REVIEW_MODEL), AI_MODEL_THINKER, plus optional AI_BASE_URL_<ROLE>, AI_API_KEY_<ROLE>,
 *  AI_PRICE_IN_PER_M_<ROLE>, AI_PRICE_OUT_PER_M_<ROLE>. Model names live only in .env, so a newer model is a one-line change. */
export function aiConfig(env: Record<string, string | undefined> = process.env): AiConfig | null {
  if (!planOn(env)) return httpConfig(env);
  const roles: AiConfig["roles"] = {};
  for (const r of AI_ROLES) {
    const U = r.toUpperCase(), own = env[`AI_BASE_URL_${U}`];                  // a role pointed at another provider stays there; the others run on the plan
    roles[r] = own ? { model: env[`AI_MODEL_${U}`] || env.AI_MODEL || "", baseUrl: own.replace(/\/$/, ""), apiKey: env[`AI_API_KEY_${U}`] || "", priceInPerM: Number(env[`AI_PRICE_IN_PER_M_${U}`] ?? 0), priceOutPerM: Number(env[`AI_PRICE_OUT_PER_M_${U}`] ?? 0) }
      : { model: env[`AI_PLAN_MODEL_${U}`] || PLAN_MODELS[r].model, baseUrl: PLAN_URL, apiKey: "", priceInPerM: 0, priceOutPerM: 0 };
  }
  return { baseUrl: PLAN_URL, apiKey: "", model: PLAN_MODELS.writer.model, reviewModel: PLAN_MODELS.reviewer.model, priceInPerM: 0, priceOutPerM: 0, timeoutMs: Number(env.AI_TIMEOUT_MS || 120000), roles, backup: httpConfig(env) ?? undefined };
}
function httpConfig(env: Record<string, string | undefined>): AiConfig | null {
  const baseUrl = env.AI_BASE_URL, model = env.AI_MODEL;
  if (!baseUrl || !model) return null;                       // offline mode
  const cfg: AiConfig = { baseUrl: baseUrl.replace(/\/$/, ""), apiKey: env.AI_API_KEY || "", model, reviewModel: env.AI_MODEL_REVIEWER || env.AI_REVIEW_MODEL || model,
    priceInPerM: Number(env.AI_PRICE_IN_PER_M || 0), priceOutPerM: Number(env.AI_PRICE_OUT_PER_M || 0), timeoutMs: Number(env.AI_TIMEOUT_MS || 30000), roles: {} };
  for (const r of AI_ROLES) {
    const U = r.toUpperCase(), own = env[`AI_BASE_URL_${U}`];
    const m = env[`AI_MODEL_${U}`] || (r === "reviewer" ? env.AI_REVIEW_MODEL : undefined);
    if (!m && !own) continue;
    cfg.roles![r] = { model: m || model, baseUrl: (own || baseUrl).replace(/\/$/, ""), apiKey: own ? env[`AI_API_KEY_${U}`] || "" : env[`AI_API_KEY_${U}`] || cfg.apiKey,
      priceInPerM: Number(env[`AI_PRICE_IN_PER_M_${U}`] ?? (own ? 0 : cfg.priceInPerM)), priceOutPerM: Number(env[`AI_PRICE_OUT_PER_M_${U}`] ?? (own ? 0 : cfg.priceOutPerM)) };
  }
  return cfg;
}
/** The endpoint a role uses: its own settings if it has them, otherwise the default. */
export function endpointFor(cfg: AiConfig, role: AiRole): RoleEndpoint {
  const own = cfg.roles?.[role];
  if (own) return own;
  return { model: role === "reviewer" ? cfg.reviewModel : cfg.model, baseUrl: cfg.baseUrl, apiKey: cfg.apiKey, priceInPerM: cfg.priceInPerM, priceOutPerM: cfg.priceOutPerM };
}
/** The routing table, for the Assurance page and /api/health. Never contains keys. */
export function routingTable(cfg: AiConfig | null = aiConfig()) {
  return AI_ROLES.map((role) => {
    if (!cfg) return { role, job: ROLE_JOB[role], model: null, provider: null, own: false };
    const e = endpointFor(cfg, role); if (e.baseUrl === PLAN_URL) return { role, job: ROLE_JOB[role], model: e.model, provider: "your plan", own: true };
    let host = e.baseUrl; try { host = new URL(e.baseUrl).host; } catch { /* keep as given */ }
    return { role, job: ROLE_JOB[role], model: e.model, provider: host, own: !!cfg.roles?.[role] };
  });
}

const LOG: AiCall[] = [];
export const aiLog = () => LOG;
/** How an endpoint that runs on the owner's plan is marked. */
export const PLAN_ENDPOINT = PLAN_URL;
export const resetAiLog = () => { LOG.length = 0; };
/** Every call goes through here. A call with a transport of its own is a test: it is logged, not counted as use. */
export function logCall(c: AiCall, count = true) { LOG.push(c); if (LOG.length > 2000) LOG.splice(0, LOG.length - 2000); if (count) tally(c); }
const approxTokens = (s: string) => Math.ceil(s.length / 4);

/** A check on the model's answer. The helpers below also carry the same rule as a JSON Schema (json), which is shown to the model or enforced by the plan. */
export type Validator<T> = ((x: unknown) => { ok: true; value: T } | { ok: false; error: string }) & { json?: object };
const carry = <T>(v: (x: unknown) => { ok: true; value: T } | { ok: false; error: string }, json: object | undefined): Validator<T> => (json ? Object.assign(v, { json }) : v);
export type Transport = (cfg: AiConfig, model: string, system: string, user: string) => Promise<{ text: string; tokensIn?: number; tokensOut?: number; planUsd?: number }>;

export const httpTransport: Transport = async (cfg, model, system, user) => {
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), cfg.timeoutMs);
  try {
    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: "POST", signal: ctl.signal,
      headers: { "content-type": "application/json", ...(cfg.apiKey ? { authorization: `Bearer ${cfg.apiKey}` } : {}) },
      body: JSON.stringify({ model, temperature: 0, messages: [{ role: "system", content: system }, { role: "user", content: user }], response_format: { type: "json_object" } }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const j = (await res.json()) as { choices?: { message?: { content?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } };
    return { text: j.choices?.[0]?.message?.content ?? "", tokensIn: j.usage?.prompt_tokens, tokensOut: j.usage?.completion_tokens };
  } finally { clearTimeout(timer); }
};

/** The owner's plan: the model is an alias, the call runs without tools, the cost is part of the plan. */
const planTransport = (role: AiRole, schema?: object, owner?: boolean, effort?: Effort): Transport => async (cfg, model, system, user) => { const r = await planCall({ role, owner, effort, model, system, user, schema, timeoutMs: cfg.timeoutMs }); return { text: r.json !== undefined ? JSON.stringify(r.json) : r.text, tokensIn: r.tokensIn, tokensOut: r.tokensOut, planUsd: r.listUsd }; };

/** The same question within a few minutes gets the same answer without a second call. A data conflict re-runs a whole transaction, the model call
 *  inside it included, and the owner taps "Suggest a reply" twice: neither should use the plan again. */
const CACHE_MS = 10 * 60000, memo = new Map<string, { at: number; value: unknown }>();
const memoKey = (...x: string[]) => crypto.createHash("sha256").update(x.join("\u0000")).digest("hex");
export const resetAiCache = () => memo.clear();

function parseJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  try { return JSON.parse(t); } catch { const m = t.match(/\{[\s\S]*\}/); if (m) return JSON.parse(m[0]); throw new Error("not JSON"); }
}

const LEGACY: Record<string, AiRole> = { main: "writer", review: "reviewer" };
/** Owner-approved pause (a Division 7 repair): until then every call returns the rule-based fallback without contacting the provider. */
const gp = globalThis as unknown as { __aiPausedUntil?: string };
export const setModelPause = (until?: string | null) => { gp.__aiPausedUntil = until ?? undefined; };
export const modelPausedUntil = (now = Date.now()) => (gp.__aiPausedUntil && Date.parse(gp.__aiPausedUntil) > now ? gp.__aiPausedUntil : null);
/** Ask the model for JSON of type T. Returns the fallback (rule-based) result whenever the model is off, fails, times out or returns something invalid.
 *  role picks the model: reader (extraction), writer (drafts, the default), reviewer, thinker.
 *  owner: the owner typed this and waits; it may use the part of the plan that is kept for him, and it is never answered from memory.
 *  level: how hard the work is (route.ts). It picks the model and how much it thinks, instead of role; a repeat after an invalid answer runs one level higher.
 *  effort: more or less thinking than the level has by itself, where the comparison showed that it matters. */
export async function aiJson<T>(task: string, o: { system: string; user: string; validate: Validator<T>; fallback: T; role?: AiRole | "main" | "review"; cfg?: AiConfig | null; transport?: Transport; owner?: boolean; level?: Level; effort?: Effort }): Promise<{ value: T; usedModel: boolean; error?: string }> {
  const done = jobStart(jobOf(task)); try { return await aiJsonNow(task, o); } finally { done(); }
}
async function aiJsonNow<T>(task: string, o: Parameters<typeof aiJson<T>>[1]): Promise<{ value: T; usedModel: boolean; error?: string }> {
  const cfg = o.cfg === undefined ? aiConfig() : o.cfg;
  const t0 = Date.now();
  if (!cfg) return { value: o.fallback, usedModel: false };
  if (modelPausedUntil()) return { value: o.fallback, usedModel: false, error: "model paused by the owner" };
  const at = (attempt: number) => {
    const step = o.level ? STEPS[levelFor(o.level, attempt, { owner: o.owner })] : undefined, role: AiRole = step?.role ?? ((o.role && (LEGACY[o.role] ?? o.role)) as AiRole || "writer");
    let ep = endpointFor(cfg, role);
    if (!o.transport && ep.baseUrl === PLAN_URL && cfg.backup && planPaused()) ep = endpointFor(cfg.backup, role);          // the plan's limit is reached: the backup endpoint answers until it resets
    const onPlan = ep.baseUrl === PLAN_URL;
    return { role, ep, model: ep.model, call: { ...cfg, baseUrl: ep.baseUrl, apiKey: ep.apiKey } as AiConfig, transport: o.transport ?? (onPlan ? planTransport(role, o.validate.json, o.owner, attempt ? step?.effort : o.effort ?? step?.effort) : httpTransport),
      system: !o.transport && !onPlan && o.validate.json ? `${o.system}\nThe JSON must match this schema: ${JSON.stringify(o.validate.json)}` : o.system };
  };
  let { role, ep, model, call, transport, system } = at(0);
  const key = o.transport || o.owner ? "" : memoKey(task, ep.baseUrl, model, o.system, o.user), hit = key ? memo.get(key) : undefined;
  if (hit && Date.now() - hit.at < CACHE_MS) return { value: structuredClone(hit.value) as T, usedModel: true };
  let lastErr = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt && o.level) ({ role, ep, model, call, transport, system } = at(attempt));
    try {
      const r = await transport(call, model, system, attempt === 0 ? o.user : `${o.user}\n\nYour previous answer was invalid (${lastErr}). Return only valid JSON that follows the schema.`);
      const v = o.validate(parseJson(r.text));
      if (v.ok) {
        const tin = r.tokensIn ?? approxTokens(o.system + o.user), tout = r.tokensOut ?? approxTokens(r.text);
        logCall({ t: new Date().toISOString(), task, role, model, ok: true, usedFallback: false, ms: Date.now() - t0, tokensIn: tin, tokensOut: tout, costUsd: (tin * ep.priceInPerM + tout * ep.priceOutPerM) / 1e6, planUsd: r.planUsd }, !o.transport);
        if (key) { memo.set(key, { at: Date.now(), value: structuredClone(v.value) }); if (memo.size > 200) memo.delete(memo.keys().next().value!); }
        return { value: v.value, usedModel: true };
      }
      lastErr = v.error;
    } catch (e) { lastErr = e instanceof Error ? e.message : String(e); if ((e as { kind?: string })?.kind === "limit" || (e as { kind?: string })?.kind === "setup") break; }   // trying again would only fail again
  }
  logCall({ t: new Date().toISOString(), task, role, model, ok: false, usedFallback: true, ms: Date.now() - t0, tokensIn: 0, tokensOut: 0, costUsd: 0, error: lastErr.replace(/key=[^&\s]+|Bearer \S+/gi, "[hidden]") }, !o.transport);
  return { value: o.fallback, usedModel: false, error: lastErr };
}

// ---- tiny schema helpers (no dependency)
export const str = (max = 500): Validator<string> => carry((x) => typeof x === "string" && x.length <= max ? { ok: true, value: x } : { ok: false, error: typeof x === "string" ? `text longer than ${max} characters` : "expected string" }, { type: "string", maxLength: max });
/** Text that may be left out: missing or null counts as empty. */
export const optStr = (max = 500): Validator<string> => { const s = str(max); return carry((x) => (x === undefined || x === null ? { ok: true, value: "" } : s(x)), s.json); };
export function obj<T>(shape: { [K in keyof T]: Validator<T[K]> }): Validator<T> {
  const keys = Object.keys(shape) as (keyof T)[], json = keys.every((k) => shape[k].json) ? { type: "object", properties: Object.fromEntries(keys.map((k) => [k, shape[k].json])), required: keys, additionalProperties: false } : undefined;
  return carry<T>((x) => {
    if (typeof x !== "object" || x === null) return { ok: false, error: "expected object" };
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(shape) as (keyof T)[]) {
      const r = shape[k]((x as Record<string, unknown>)[k as string]);
      if (!r.ok) return { ok: false, error: `${String(k)}: ${r.error}` };
      out[k as string] = r.value;
    }
    return { ok: true, value: out as T };     // unknown keys are dropped: the model cannot add fields
  }, json);
}
export const num = (min: number, max: number): Validator<number> => carry((x) => typeof x === "number" && isFinite(x) && x >= min && x <= max ? { ok: true, value: x } : { ok: false, error: `expected number in [${min},${max}]` }, { type: "number", minimum: min, maximum: max });
export const nullable = <T>(v: Validator<T>): Validator<T | null> => carry<T | null>((x) => (x === null || x === undefined ? { ok: true, value: null } : v(x)), v.json && { anyOf: [v.json, { type: "null" }] });
export const oneOf = <T extends string>(...vals: T[]): Validator<T> => carry<T>((x) => (vals.includes(x as T) ? { ok: true, value: x as T } : { ok: false, error: `expected one of ${vals.join("|")}` }), { type: "string", enum: vals });
/** A list. Items past max are dropped: a sixth good point is no reason to throw the whole answer away. */
export const arr = <T>(v: Validator<T>, max = 50): Validator<T[]> => carry<T[]>((x) => {
  if (!Array.isArray(x)) return { ok: false, error: "expected array" };
  const out: T[] = [];
  for (const e of x.slice(0, max)) { const r = v(e); if (!r.ok) return { ok: false, error: r.error }; out.push(r.value); }
  return { ok: true, value: out };
}, v.json && { type: "array", items: v.json, maxItems: max });

/** A question that needs the web. Only the owner's plan can do this (its app searches; nothing else may be read, written or run), so without
 *  AI_PROVIDER=plan the answer is null and the caller uses its own way. Logged like every other call. */
export async function aiResearch<T>(task: string, o: { system: string; user: string; validate: Validator<T>; model?: string; timeoutMs?: number }): Promise<{ value: T | null; error?: string }> {
  if (!planOn()) return { value: null, error: "web research needs AI_PROVIDER=plan" };
  if (modelPausedUntil()) return { value: null, error: "model paused by the owner" };
  const t0 = Date.now(), done = jobStart(jobOf(task)); let error: string, model = o.model ?? process.env.AI_PLAN_MODEL_RESEARCHER ?? PLAN_MODELS.researcher.model;
  try {
    const r = await planCall({ role: "researcher", model, system: o.system, user: o.user, schema: o.validate.json, search: true, timeoutMs: o.timeoutMs ?? 300000 }); model = r.model || model;
    const v = o.validate(r.json ?? parseJson(r.text));
    if (v.ok) { logCall({ t: new Date().toISOString(), task, role: "reader", model, ok: true, usedFallback: false, ms: Date.now() - t0, tokensIn: r.tokensIn, tokensOut: r.tokensOut, costUsd: 0, planUsd: r.listUsd }); return { value: v.value }; }
    error = v.error;
  } catch (e) { error = e instanceof Error ? e.message : String(e); } finally { done(); }
  logCall({ t: new Date().toISOString(), task, role: "reader", model, ok: false, usedFallback: true, ms: Date.now() - t0, tokensIn: 0, tokensOut: 0, costUsd: 0, error });
  return { value: null, error };
}

/** Usage summary used by the assurance page. */
export function aiUsage(log: AiCall[] = LOG) {
  const n = log.length, fails = log.filter((c) => !c.ok).length;
  const ms = log.map((c) => c.ms).sort((a, b) => a - b);
  const byRole: Record<string, { calls: number; failures: number; costUsd: number }> = {};
  for (const c of log) { const k = c.role ?? "writer", x = (byRole[k] ??= { calls: 0, failures: 0, costUsd: 0 }); x.calls++; if (!c.ok) x.failures++; x.costUsd += c.costUsd; }
  return { byRole, calls: n, failures: fails, failureRate: n ? fails / n : 0, p50ms: ms[Math.floor(ms.length * 0.5)] ?? 0, p95ms: ms[Math.min(ms.length - 1, Math.floor(ms.length * 0.95))] ?? 0, costUsd: log.reduce((a, c) => a + c.costUsd, 0), tokensIn: log.reduce((a, c) => a + c.tokensIn, 0), tokensOut: log.reduce((a, c) => a + c.tokensOut, 0) };
}
