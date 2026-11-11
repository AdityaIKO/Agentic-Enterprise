// AI gateway: the only place that talks to a language model.
// - Provider-agnostic: any OpenAI-compatible chat endpoint (local Ollama, free cloud tiers, paid APIs). Nothing configured = offline mode.
// - Typed output: every call asks for JSON, validates it against a schema, retries once, then falls back to the rule-based result.
// - Every call is logged (task, model, latency, tokens, estimated cost) so cost per task and error rate can be measured.
// Agents never trust model output for numbers, prices or claims: callers validate and the guards (guard.ts, quote floor) have the last word.

export interface AiConfig { baseUrl: string; apiKey: string; model: string; reviewModel: string; priceInPerM: number; priceOutPerM: number; timeoutMs: number }
export interface AiCall { t: string; task: string; model: string; ok: boolean; usedFallback: boolean; ms: number; tokensIn: number; tokensOut: number; costUsd: number; error?: string }

export function aiConfig(env: Record<string, string | undefined> = process.env): AiConfig | null {
  const baseUrl = env.AI_BASE_URL, model = env.AI_MODEL;
  if (!baseUrl || !model) return null;                       // offline mode
  return { baseUrl: baseUrl.replace(/\/$/, ""), apiKey: env.AI_API_KEY || "", model, reviewModel: env.AI_REVIEW_MODEL || model,
    priceInPerM: Number(env.AI_PRICE_IN_PER_M || 0), priceOutPerM: Number(env.AI_PRICE_OUT_PER_M || 0), timeoutMs: Number(env.AI_TIMEOUT_MS || 30000) };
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

/** Ask the model for JSON of type T. Returns the fallback (rule-based) result whenever the model is off, fails, times out or returns something invalid. */
export async function aiJson<T>(task: string, o: { system: string; user: string; validate: Validator<T>; fallback: T; role?: "main" | "review"; cfg?: AiConfig | null; transport?: Transport }): Promise<{ value: T; usedModel: boolean; error?: string }> {
  const cfg = o.cfg === undefined ? aiConfig() : o.cfg;
  const transport = o.transport ?? httpTransport;
  const t0 = Date.now();
  if (!cfg) return { value: o.fallback, usedModel: false };
  const model = o.role === "review" ? cfg.reviewModel : cfg.model;
  let lastErr = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await transport(cfg, model, o.system, attempt === 0 ? o.user : `${o.user}\n\nYour previous answer was invalid (${lastErr}). Return only valid JSON that follows the schema.`);
      const v = o.validate(parseJson(r.text));
      if (v.ok) {
        const tin = r.tokensIn ?? approxTokens(o.system + o.user), tout = r.tokensOut ?? approxTokens(r.text);
        LOG.push({ t: new Date().toISOString(), task, model, ok: true, usedFallback: false, ms: Date.now() - t0, tokensIn: tin, tokensOut: tout, costUsd: (tin * cfg.priceInPerM + tout * cfg.priceOutPerM) / 1e6 });
        return { value: v.value, usedModel: true };
      }
      lastErr = v.error;
    } catch (e) { lastErr = e instanceof Error ? e.message : String(e); }
  }
  LOG.push({ t: new Date().toISOString(), task, model, ok: false, usedFallback: true, ms: Date.now() - t0, tokensIn: 0, tokensOut: 0, costUsd: 0, error: lastErr });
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
  return { calls: n, failures: fails, failureRate: n ? fails / n : 0, p50ms: ms[Math.floor(ms.length * 0.5)] ?? 0, p95ms: ms[Math.min(ms.length - 1, Math.floor(ms.length * 0.95))] ?? 0, costUsd: log.reduce((a, c) => a + c.costUsd, 0), tokensIn: log.reduce((a, c) => a + c.tokensIn, 0), tokensOut: log.reduce((a, c) => a + c.tokensOut, 0) };
}
