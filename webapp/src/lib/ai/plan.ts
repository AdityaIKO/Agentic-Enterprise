/** The owner's own subscription as the model provider (AI_PROVIDER=plan), through its command-line app in non-interactive mode.
 *  No API key and no extra bill: calls count toward the plan's normal usage limits. Used by the gateway (text), media.ts (pictures) and the
 *  buyer researcher (web search). Rules this file enforces, whatever the caller does:
 *   - Own login only. The app must be installed and signed in on this machine. KCMAS never sees, stores or forwards the login.
 *   - Never a surprise bill: API keys are removed from the environment of the call, because a key would take precedence over the plan.
 *   - Nothing of KCMAS leaks into it: it runs in an empty folder, without the project's settings, with a short list of environment variables
 *     (no bot tokens, passwords or contact key), and prompts go through stdin, not the command line.
 *   - No tools. A text call can only answer. Only the buyer researcher may search the web, and nothing may read or write files or run commands.
 *   - Limits: a daily cap on calls and on searches, two calls at a time, and when the plan's usage limit is reached every call stops until it
 *     resets (the caller then uses its rules). Counters live next to the data file, so a restart does not reset them.
 *   - The last part of the plan's 5-hour limit is kept for the owner (AI_PLAN_KEEP_PCT, 10): the agents stop there, a question typed by the owner still runs.
 *     How full the 5-hour and the weekly limit are comes from the app itself, with every answer. Other work on the same plan counts there too. */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const PLAN_URL = "plan:";
export type Effort = "low" | "medium" | "high";
/** Default model per role: aliases, so a newer model of the same family is used as soon as the app knows it. Override with AI_MODEL_<ROLE>. */
export const PLAN_MODELS: Record<string, { model: string; effort: Effort }> = {
  reader: { model: "haiku", effort: "low" }, writer: { model: "sonnet", effort: "medium" }, reviewer: { model: "opus", effort: "low" }, thinker: { model: "opus", effort: "medium" },
  vision: { model: "sonnet", effort: "low" }, researcher: { model: "sonnet", effort: "low" }, chat: { model: "sonnet", effort: "low" },
};
export const planOn = (env: Record<string, string | undefined> = process.env) => (env.AI_PROVIDER ?? "").trim().toLowerCase() === "plan";

export interface PlanRequest { role: string; model?: string; effort?: Effort; system: string; user: string; schema?: object; search?: boolean; images?: { data: Buffer; mime: string }[]; timeoutMs?: number; owner?: boolean /* the owner waits for this answer */ }
export interface PlanAnswer { text: string; json?: unknown; tokensIn: number; tokensOut: number; listUsd: number; model: string; searches: number }
/** kind "limit": the plan's usage limit or KCMAS's own cap; "setup": not installed, not signed in, too old; "failed": anything else. */
export class PlanError extends Error { constructor(message: string, public kind: "limit" | "setup" | "failed") { super(message); } }

// ---------------------------------------------------------------- counters and pauses, kept next to the data file
export interface PlanUsage { date: string; calls: number; searches: number; failed: number; listUsd: number; byRole: Record<string, number>; pausedUntil?: string; pauseReason?: string; lastOk?: string; lastError?: string; limits?: PlanLimits }
/** How much of the plan is used: share 0..1 of the 5-hour and of the weekly limit, when each starts again, and when the app said so. */
export interface PlanWindow { used: number; resetsAt: string } export interface PlanLimits { at: string; fiveHour?: PlanWindow; week?: PlanWindow }
const usageFile = () => path.join(path.dirname(process.env.DATA_FILE || path.join(process.cwd(), "data", "store.json")), "plan-usage.json");
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export function planUsage(): PlanUsage {
  let u: PlanUsage | null = null; try { u = JSON.parse(fs.readFileSync(usageFile(), "utf8")) as PlanUsage; } catch { /* first call */ }
  const fresh: PlanUsage = { date: today(), calls: 0, searches: 0, failed: 0, listUsd: 0, byRole: {} };
  return u?.date === fresh.date ? u : { ...fresh, pausedUntil: u?.pausedUntil, pauseReason: u?.pauseReason, lastOk: u?.lastOk, lastError: u?.lastError, limits: u?.limits };
}
function saveUsage(change: (u: PlanUsage) => void) {
  const u = planUsage(); change(u);
  try { fs.mkdirSync(path.dirname(usageFile()), { recursive: true }); const tmp = `${usageFile()}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(u)); fs.renameSync(tmp, usageFile()); } catch { /* read-only disk: no counters */ }
}
const cap = (name: string, dflt: number) => { const n = Number(process.env[name]); return Number.isFinite(n) && n >= 0 && process.env[name] !== "" && process.env[name] !== undefined ? n : dflt; };
export const planCaps = () => ({ calls: cap("AI_PLAN_DAILY_CALLS", 200), searches: cap("AI_PLAN_DAILY_SEARCHES", 6) });
export const planPaused = (now = Date.now()) => { const u = planUsage(); return u.pausedUntil && Date.parse(u.pausedUntil) > now ? { until: u.pausedUntil, why: u.pauseReason ?? "" } : null; };
/** The owner lifts a pause (after signing in, or when the limit was raised). */
export const clearPlanPause = () => saveUsage((u) => { u.pausedUntil = undefined; u.pauseReason = undefined; });
/** The part of the 5-hour limit that stays for the owner, 0..1. */
export const planKeep = () => Math.min(90, cap("AI_PLAN_KEEP_PCT", 10)) / 100;
/** The limits as they are now: a window that has started again since the last answer counts as empty, one never seen is missing. */
export function planLimits(now = Date.now(), u = planUsage()): PlanLimits | null {
  if (!u.limits) return null; const w = (x?: PlanWindow) => (x && Date.parse(x.resetsAt) <= now ? { used: 0, resetsAt: "" } : x); return { at: u.limits.at, fiveHour: w(u.limits.fiveHour), week: w(u.limits.week) };
}
/** Reads the app's own report of the limits. An unknown or half-filled report changes nothing. */
export function readLimits(x: unknown, now = Date.now()): PlanLimits | null {
  const i = (x as { rate_limit_info?: { unifiedWindows?: Record<string, { utilization?: number; resetsAt?: number }> } })?.rate_limit_info?.unifiedWindows; if (!i) return null;
  const w = (k: string): PlanWindow | undefined => { const v = i[k]; return typeof v?.utilization === "number" && typeof v.resetsAt === "number" ? { used: Math.max(0, Math.min(1, v.utilization)), resetsAt: new Date(v.resetsAt * 1000).toISOString() } : undefined; };
  const fiveHour = w("five_hour"), week = w("seven_day"); return fiveHour || week ? { at: new Date(now).toISOString(), fiveHour, week } : null;
}
const pause = (ms: number, why: string) => saveUsage((u) => { u.pausedUntil = new Date(Date.now() + ms).toISOString(); u.pauseReason = why.slice(0, 200); });

const LIMIT = /hit your .{0,40}limit|usage limit|limit reached|out of (?:extra )?usage|rate.?limit/i;
const SETUP = /not logged in|please run \/login|log ?in again|invalid api key|authentication|oauth token|unauthori[sz]ed|account.{0,20}(?:hold|disabled)/i;
/** "resets 3:45pm" -> how long until then (the next time the clock shows it). An hour when the message gives no time. */
export function resetIn(message: string, now = new Date()): number {
  const m = message.match(/resets?\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)/i); if (!m) return 3600000;
  const t = new Date(now); t.setHours((+m[1] % 12) + (/pm/i.test(m[3]) ? 12 : 0), +(m[2] ?? 0), 0, 0);
  if (t.getTime() <= now.getTime()) t.setDate(t.getDate() + 1);
  return Math.max(60000, t.getTime() - now.getTime());
}

// ---------------------------------------------------------------- the call
/** Where the app is: AI_PLAN_COMMAND, else the usual install places, else the PATH. */
export function planCommand(): string {
  if (process.env.AI_PLAN_COMMAND) return process.env.AI_PLAN_COMMAND;
  const h = os.homedir(); return [path.join(h, ".local/bin/claude"), "/opt/homebrew/bin/claude", "/usr/local/bin/claude", path.join(h, ".claude/local/claude")].find((p) => fs.existsSync(p)) ?? "claude";
}
const KEEP = /^(PATH|HOME|USER|LOGNAME|SHELL|LANG|LC_\w+|TMPDIR|TEMP|TMP|TZ|TERM|USERPROFILE|APPDATA|LOCALAPPDATA|SYSTEMROOT|COMSPEC|PATHEXT|XDG_\w+|__CF_USER_TEXT_ENCODING|HTTPS?_PROXY|https?_proxy|NO_PROXY|no_proxy|NODE_EXTRA_CA_CERTS|SSL_CERT_\w+|CLAUDE_\w+)$/;
/** What the call may see of KCMAS's environment. API keys are left out on purpose: with one set, the app would bill the key instead of using the plan. */
export function planEnv(env: Record<string, string | undefined> = process.env, search = false): Record<string, string> {
  const out: Record<string, string> = {}; for (const [k, v] of Object.entries(env)) if (v !== undefined && KEEP.test(k)) out[k] = v;
  // The app stores every prompt for an hour, for long talks. KCMAS asks once and never comes back to it, and storing counts double: off for a single
  // question, five minutes for a web search (that one does come back to its own text, up to ten times).
  out[search ? "FORCE_PROMPT_CACHING_5M" : "DISABLE_PROMPT_CACHING"] = "1";
  if (env.CLAUDE_CODE_PROVIDER_MANAGED_BY_HOST && env.ANTHROPIC_BASE_URL) out.ANTHROPIC_BASE_URL = env.ANTHROPIC_BASE_URL;   // a managed cloud session signs in through its host
  return out;
}
export function planArgs(q: PlanRequest): string[] {
  const d = PLAN_MODELS[q.role] ?? PLAN_MODELS.writer, stream = !!q.images?.length;
  return ["-p", "--model", q.model || d.model, "--effort", q.effort ?? d.effort, "--safe-mode", "--strict-mcp-config", "--no-session-persistence", "--permission-prompts", "none",
    "--tools", q.search ? "WebSearch" : "", ...(q.search ? ["--allowedTools", "WebSearch"] : []), "--system-prompt", q.system,
    ...(stream ? ["--input-format", "stream-json"] : []), "--output-format", "stream-json", "--verbose",   // line by line: the lines before the answer say how full the plan's limits are
    ...(q.schema ? ["--json-schema", JSON.stringify(q.schema)] : [])];
}

const g = globalThis as unknown as { __planQueue?: { running: number; waiting: (() => void)[] } };
const queue = () => (g.__planQueue ??= { running: 0, waiting: [] });
export const PLAN_PARALLEL = Number(process.env.AI_PLAN_PARALLEL) || 2;
async function slot<T>(job: () => Promise<T>): Promise<T> {
  const s = queue(); if (s.running >= PLAN_PARALLEL) await new Promise<void>((r) => s.waiting.push(r)); else s.running++;
  try { return await job(); } finally { const next = s.waiting.shift(); if (next) next(); else s.running--; }
}

function run(q: PlanRequest): Promise<{ code: number | null; out: string; err: string }> {
  const cwd = path.join(os.tmpdir(), "kcmas-plan"); fs.mkdirSync(cwd, { recursive: true });              // an empty folder: no project files, no project settings
  return new Promise((resolve, reject) => {
    const p = spawn(planCommand(), planArgs(q), { cwd, env: planEnv(process.env, q.search) as NodeJS.ProcessEnv, stdio: ["pipe", "pipe", "pipe"] }); let out = "", err = "", timedOut = false;
    const kill = setTimeout(() => { timedOut = true; p.kill("SIGTERM"); setTimeout(() => p.kill("SIGKILL"), 4000).unref?.(); }, q.timeoutMs ?? 120000);
    p.stdout.on("data", (d) => { out += d; if (out.length > 8e6) p.kill("SIGKILL"); }); p.stderr.on("data", (d) => { err = (err + d).slice(-4000); });
    p.on("error", (e: NodeJS.ErrnoException) => { clearTimeout(kill); reject(new PlanError(e.code === "ENOENT" ? "the plan's command-line app is not installed on this machine (npm run doctor shows how)" : e.message, e.code === "ENOENT" ? "setup" : "failed")); });
    p.on("close", (code) => { clearTimeout(kill); if (timedOut) reject(new PlanError(`no answer within ${Math.round((q.timeoutMs ?? 120000) / 1000)} s`, "failed")); else resolve({ code, out, err }); });
    p.stdin.on("error", () => undefined);                                                               // the app ended before reading everything: the exit code tells why
    if (q.images?.length) p.stdin.end(JSON.stringify({ type: "user", message: { role: "user", content: [{ type: "text", text: q.user }, ...q.images.map((i) => ({ type: "image", source: { type: "base64", media_type: i.mime || "image/jpeg", data: i.data.toString("base64") } }))] } }) + "\n");
    else p.stdin.end(q.user);
  });
}

interface Result { type?: string; is_error?: boolean; result?: string; structured_output?: unknown; total_cost_usd?: number; modelUsage?: Record<string, { inputTokens?: number; cacheReadInputTokens?: number; cacheCreationInputTokens?: number; outputTokens?: number; webSearchRequests?: number }> }
/** One call on the plan. Throws PlanError; the callers turn that into their rule-based answer. */
export async function planCall(q: PlanRequest): Promise<PlanAnswer> {
  const check = () => {
    const p = planPaused(); if (p) throw new PlanError(`the plan is paused until ${p.until.slice(0, 16).replace("T", " ")} UTC (${p.why})`, "limit");
    const u = planUsage(), c = planCaps();
    if (u.calls >= c.calls) throw new PlanError(`today's cap of ${c.calls} calls is used (AI_PLAN_DAILY_CALLS)`, "limit");
    const w = planLimits()?.fiveHour; if (!q.owner && w && w.used >= 1 - planKeep()) throw new PlanError(`${Math.round(w.used * 100)}% of the 5-hour limit is used; the rest is kept for you until ${w.resetsAt.slice(11, 16)} UTC (AI_PLAN_KEEP_PCT)`, "limit");
    if (q.search && u.searches >= c.searches) throw new PlanError(`today's cap of ${c.searches} web researches is used (AI_PLAN_DAILY_SEARCHES)`, "limit");
  };
  check();
  return slot(async () => {
    check();                                                                                            // again: the wait may have used the last call or hit the limit
    saveUsage((u) => { u.calls++; if (q.search) u.searches++; u.byRole[q.role] = (u.byRole[q.role] ?? 0) + 1; });
    const fail = (e: PlanError): never => { saveUsage((u) => { u.failed++; u.lastError = `${new Date().toISOString().slice(0, 16)} ${e.message}`.slice(0, 240); }); throw e; };
    let r: Awaited<ReturnType<typeof run>>; try { r = await run(q); } catch (e) { return fail(e instanceof PlanError ? e : new PlanError((e as Error).message, "failed")); }
    let j: Result | null = null;
    for (const line of [r.out, ...r.out.trim().split("\n").reverse()]) { try { const x = JSON.parse(line) as Result; if (x && typeof x === "object" && (x.type === "result" || x.result !== undefined)) { j = x; break; } } catch { /* not the result line */ } }
    for (const line of r.out.split("\n").reverse()) if (line.includes('"rate_limit_event"')) { try { const l = readLimits(JSON.parse(line)); if (l) { saveUsage((u) => { u.limits = l; }); break; } } catch { /* a cut-off line */ } }
    const said = (j?.is_error ? j.result : !j ? `${r.err || r.out}` : "")?.trim().slice(0, 300) ?? "";
    if (!j || j.is_error) {
      if (LIMIT.test(said)) { pause(resetIn(said), said); return fail(new PlanError(said, "limit")); }
      if (/unknown option|unknown argument/i.test(said)) return fail(new PlanError(`the plan's command-line app is too old: update it (${said.slice(0, 80)})`, "setup"));
      if (SETUP.test(said)) { pause(15 * 60000, said); return fail(new PlanError(`the plan's app is not signed in on this machine: ${said}`, "setup")); }
      return fail(new PlanError(said || `it ended with code ${r.code} and no answer`, "failed"));
    }
    const mu = Object.entries(j.modelUsage ?? {}), sum = (f: (m: NonNullable<Result["modelUsage"]>[string]) => number) => mu.reduce((a, [, m]) => a + f(m), 0);
    saveUsage((u) => { u.listUsd = +(u.listUsd + (j!.total_cost_usd ?? 0)).toFixed(5); u.lastOk = new Date().toISOString(); });
    return { text: j.result ?? "", json: j.structured_output, model: mu.find(([k]) => k.includes((q.model || PLAN_MODELS[q.role]?.model) ?? "?"))?.[0] ?? mu.sort((a, b) => (b[1].outputTokens ?? 0) - (a[1].outputTokens ?? 0))[0]?.[0] ?? (q.model || PLAN_MODELS[q.role]?.model || ""), listUsd: j.total_cost_usd ?? 0,
      tokensIn: sum((m) => (m.inputTokens ?? 0) + (m.cacheReadInputTokens ?? 0) + (m.cacheCreationInputTokens ?? 0)), tokensOut: sum((m) => m.outputTokens ?? 0), searches: sum((m) => m.webSearchRequests ?? 0) };
  });
}
