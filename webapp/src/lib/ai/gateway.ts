// AI gateway: the only place that talks to a language model.
// - Provider-agnostic: any OpenAI-compatible chat endpoint (local Ollama, free cloud tiers, paid APIs). Nothing configured = offline mode.
// - Typed output: every call asks for JSON, validates it against a schema, retries once, then falls back to the rule-based result.
// - Every call is logged (task, model, latency, tokens, estimated cost) so cost per task and error rate can be measured.
// Agents never trust model output for numbers, prices or claims: callers validate and the guards (guard.ts, quote floor) have the last word.

export type AiRole = "reader" | "writer" | "reviewer" | "thinker";
export const AI_ROLES: AiRole[] = ["reader", "writer", "reviewer", "thinker"];
/** What each role is for. A role without its own settings uses the default model (AI_MODEL). */
export const ROLE_JOB: Record<AiRole, string> = {
  reader: "reads buyer and forwarder messages in any language and returns fields (fast, cheap)",
  writer: "drafts replies, summaries and revisions in the buyer's language",
  reviewer: "checks the writer's text; best from a different model family than the writer",
  thinker: "rare, harder reasoning: Division 7 diagnoses a system finding and picks a repair from a fixed list for the owner to approve",
};
export interface RoleEndpoint { model: string; baseUrl: string; apiKey: string; priceInPerM: number; priceOutPerM: number }
export interface AiConfig { baseUrl: string; apiKey: string; model: string; reviewModel: string; priceInPerM: number; priceOutPerM: number; timeoutMs: number; roles?: Partial<Record<AiRole, RoleEndpoint>> }
export interface AiCall { t: string; task: string; role?: AiRole; model: string; ok: boolean; usedFallback: boolean; ms: number; tokensIn: number; tokensOut: number; costUsd: number; error?: string }

/** Settings from the environment. AI_BASE_URL + AI_MODEL are the default for every role. Each role can have its own model, and its own provider:
 *  AI_MODEL_READER, AI_MODEL_WRITER, AI_MODEL_REVIEWER (or the older AI_REVIEW_MODEL), AI_MODEL_THINKER, plus optional AI_BASE_URL_<ROLE>, AI_API_KEY_<ROLE>,
 *  AI_PRICE_IN_PER_M_<ROLE>, AI_PRICE_OUT_PER_M_<ROLE>. Model names live only in .env, so a newer model is a one-line change. */
export function aiConfig(env: Record<string, string | undefined> = process.env): AiConfig | null {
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
    const e = endpointFor(cfg, role); let host = e.baseUrl; try { host = new URL(e.baseUrl).host; } catch { /* keep as given */ }
    return { role, job: ROLE_JOB[role], model: e.model, provider: host, own: !!cfg.roles?.[role] };
  });
}

const LOG: AiCall[] = [];
export const aiLog = () => LOG;
export const resetAiLog = () => { LOG.length = 0; };
const approxTokens = (s: string) => Math.ceil(s.length / 4);

export type Validator<T> = (x: unknown) => { ok: true; value: T } | { ok: false; error: string };
export type Transport = (cfg: AiConfig, model: string, system: string, user: string) => Promise<{ text: string; tokensIn?: number; tokensOut?: number }>;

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
 *  role picks the model: reader (extraction), writer (drafts, the default), reviewer, thinker. */
export async function aiJson<T>(task: string, o: { system: string; user: string; validate: Validator<T>; fallback: T; role?: AiRole | "main" | "review"; cfg?: AiConfig | null; transport?: Transport }): Promise<{ value: T; usedModel: boolean; error?: string }> {
  const cfg = o.cfg === undefined ? aiConfig() : o.cfg;
  const transport = o.transport ?? httpTransport;
  const t0 = Date.now();
  if (!cfg) return { value: o.fallback, usedModel: false };
  if (modelPausedUntil()) return { value: o.fallback, usedModel: false, error: "model paused by the owner" };
  const role: AiRole = (o.role && (LEGACY[o.role] ?? o.role)) as AiRole || "writer";
  const ep = endpointFor(cfg, role), model = ep.model;
  const call: AiConfig = { ...cfg, baseUrl: ep.baseUrl, apiKey: ep.apiKey };
  let lastErr = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await transport(call, model, o.system, attempt === 0 ? o.user : `${o.user}\n\nYour previous answer was invalid (${lastErr}). Return only valid JSON that follows the schema.`);
      const v = o.validate(parseJson(r.text));
      if (v.ok) {
        const tin = r.tokensIn ?? approxTokens(o.system + o.user), tout = r.tokensOut ?? approxTokens(r.text);
        LOG.push({ t: new Date().toISOString(), task, role, model, ok: true, usedFallback: false, ms: Date.now() - t0, tokensIn: tin, tokensOut: tout, costUsd: (tin * ep.priceInPerM + tout * ep.priceOutPerM) / 1e6 });
        if (LOG.length > 2000) LOG.splice(0, LOG.length - 2000);
        return { value: v.value, usedModel: true };
      }
      lastErr = v.error;
    } catch (e) { lastErr = e instanceof Error ? e.message : String(e); }
  }
  LOG.push({ t: new Date().toISOString(), task, role, model, ok: false, usedFallback: true, ms: Date.now() - t0, tokensIn: 0, tokensOut: 0, costUsd: 0, error: lastErr.replace(/key=[^&\s]+|Bearer \S+/gi, "[hidden]") });
  if (LOG.length > 2000) LOG.splice(0, LOG.length - 2000);
  return { value: o.fallback, usedModel: false, error: lastErr };
}

// ---- tiny schema helpers (no dependency)
export const str = (max = 500) => (x: unknown) => typeof x === "string" && x.length <= max ? { ok: true as const, value: x } : { ok: false as const, error: "expected string" };
export function obj<T>(shape: { [K in keyof T]: Validator<T[K]> }): Validator<T> {
  return (x) => {
    if (typeof x !== "object" || x === null) return { ok: false, error: "expected object" };
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(shape) as (keyof T)[]) {
      const r = shape[k]((x as Record<string, unknown>)[k as string]);
      if (!r.ok) return { ok: false, error: `${String(k)}: ${r.error}` };
      out[k as string] = r.value;
    }
    return { ok: true, value: out as T };     // unknown keys are dropped: the model cannot add fields
  };
}
export const num = (min: number, max: number) => (x: unknown) => typeof x === "number" && isFinite(x) && x >= min && x <= max ? { ok: true as const, value: x } : { ok: false as const, error: `expected number in [${min},${max}]` };
export const nullable = <T>(v: Validator<T>): Validator<T | null> => (x) => (x === null || x === undefined ? { ok: true, value: null } : v(x));
export const oneOf = <T extends string>(...vals: T[]): Validator<T> => (x) => (vals.includes(x as T) ? { ok: true, value: x as T } : { ok: false, error: `expected one of ${vals.join("|")}` });
export const arr = <T>(v: Validator<T>, max = 50): Validator<T[]> => (x) => {
  if (!Array.isArray(x) || x.length > max) return { ok: false, error: "expected array" };
  const out: T[] = [];
  for (const e of x) { const r = v(e); if (!r.ok) return { ok: false, error: r.error }; out.push(r.value); }
  return { ok: true, value: out };
};

/** Usage summary used by the assurance page. */
export function aiUsage(log: AiCall[] = LOG) {
  const n = log.length, fails = log.filter((c) => !c.ok).length;
  const ms = log.map((c) => c.ms).sort((a, b) => a - b);
  const byRole: Record<string, { calls: number; failures: number; costUsd: number }> = {};
  for (const c of log) { const k = c.role ?? "writer", x = (byRole[k] ??= { calls: 0, failures: 0, costUsd: 0 }); x.calls++; if (!c.ok) x.failures++; x.costUsd += c.costUsd; }
  return { byRole, calls: n, failures: fails, failureRate: n ? fails / n : 0, p50ms: ms[Math.floor(ms.length * 0.5)] ?? 0, p95ms: ms[Math.min(ms.length - 1, Math.floor(ms.length * 0.95))] ?? 0, costUsd: log.reduce((a, c) => a + c.costUsd, 0), tokensIn: log.reduce((a, c) => a + c.tokensIn, 0), tokensOut: log.reduce((a, c) => a + c.tokensOut, 0) };
}
