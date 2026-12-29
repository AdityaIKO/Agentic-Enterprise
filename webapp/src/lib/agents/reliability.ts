/** Division 7, Reliability and Security: watches the system itself, not the business.
 *  Five checks, each a pure function over the store, the AI call log and the process. They report and propose. They never repair, restart
 *  or change settings on their own, and never touch business data: a repair runs only after the owner approves it (ops/fixes.ts).
 *  The one thing this division writes unasked, besides its own report, is a daily backup copy of the data file.
 *   7.1 Health monitor        the data file loads, the scheduler and bots run, routines did not fail
 *   7.2 Security sentinel     prompt-injection attempts, failed bot pairings, policy violations, missing keys
 *   7.3 Integrity auditor     the audit hash chain, broken links between records, backups and their age
 *   7.4 Release guard         result of the last test, build and dependency audit run (npm run guard writes it)
 *   7.5 Model and cost watcher model failure rate, latency, spend against AI_DAILY_BUDGET_USD, reviewer = writer
 *  Warnings and critical findings go to the owner through Bot Operasi (once each per day) and onto the Assurance page.
 *  Repairs: the thinker model (ops/fixes.ts) explains a finding and picks a repair from a fixed list; the repair is a proposal ("system_fix")
 *  and runs only when the owner approves it. About a minute later the next check says whether it worked. A critical finding without a repair
 *  becomes a "note" proposal, so it sits on Today until the owner has seen it. */
import { authSetup } from "../auth/session";
import fs from "node:fs";
import path from "node:path";
import type { Store } from "../types";
import { audit, auditIntact, dataFile } from "../store";
import { trackHealth } from "./vessel-health";
import { aiConfig, aiLog, aiUsage, endpointFor, modelPausedUntil, type AiCall } from "../ai/gateway";
import { planOn, planPaused, planUsage, planCaps } from "../ai/plan";

export type Level = "ok" | "info" | "warn" | "critical";
export type Unit = "7.1" | "7.2" | "7.3" | "7.4" | "7.5";
export const UNITS: Record<Unit, string> = { "7.1": "Health monitor", "7.2": "Security sentinel", "7.3": "Integrity auditor", "7.4": "Release guard", "7.5": "Model and cost watcher" };
export interface Finding { key: string; unit: Unit; level: Level; title: string; detail: string; suggest?: string }
export interface ReliabilityState { lastRun?: string; findings: Finding[]; reported: Record<string, string>; lastBackup?: string; verify?: Record<string, { fixId: string; at: string }> }
export interface Verified { key: string; fixId: string; ok: boolean; title: string }
export const VERIFY_AFTER_MS = 60000;
export interface Runtime { scheduler: boolean; bots: Record<string, boolean>; env: Record<string, string | undefined>; now: number; guardFile?: string; backupDir?: string; ais?: { state: string; since?: string; lastMessage?: string; error?: string } }

const DAY = 86400000;
const since = (s: Store, ms: number, now: number) => s.audit.filter((a) => now - Date.parse(a.t) < ms);
const f = (unit: Unit, key: string, level: Level, title: string, detail: string, suggest?: string): Finding => ({ key: `${unit}:${key}`, unit, level, title, detail, ...(suggest ? { suggest } : {}) });

/** 7.1 */
export function healthChecks(s: Store, rt: Runtime): Finding[] {
  const out: Finding[] = [];
  out.push(rt.scheduler ? f("7.1", "scheduler", "ok", "Scheduler running", "Daily routines and these checks run on time.")
    : f("7.1", "scheduler", rt.env.ROUTINES === "off" ? "info" : "warn", "Scheduler not running", "Daily routines, the 08:30 briefing and these checks do not run by themselves.", "Restart the app with npm run dev or npm start. ROUTINES=off in .env turns it off on purpose."));
  const failed = since(s, DAY, rt.now).filter((a) => a.event === "routine.failed");
  if (failed.length) out.push(f("7.1", "routines", "warn", `${failed.length} routine run(s) failed in the last 24 h`, failed.slice(-3).map((a) => a.detail).join(" | "), "Open Activity, read the error, and run the routine again from Settings."));
  for (const [name, tokenVar] of [["content", "TELEGRAM_BOT_TOKEN"], ["leads", "TELEGRAM_LEADS_BOT_TOKEN"], ["ops", "TELEGRAM_OPS_BOT_TOKEN"]] as const)
    if (rt.env[tokenVar] && !rt.bots[name]) out.push(f("7.1", `bot-${name}`, "warn", `The ${name} bot is not polling`, `${name === "content" ? "The content bot token" : tokenVar} is set but the bot loop is not running in this process.`, "Restart the app. If it stops again, check the token with @BotFather."));
  if (rt.env.SITE_EMAIL || rt.env.SITE_PASSWORD) {                       // the krakacoal.com connection (SITE_URL and the key alone serve the login)
    const miss = ["SITE_URL", "SITE_FIREBASE_API_KEY", "SITE_EMAIL", "SITE_PASSWORD"].filter((k) => !rt.env[k]);
    if (miss.length) out.push(f("7.1", "site-config", "warn", "Website connection half set up", `${miss.join(", ")} missing in webapp/.env, so website leads and blog posts are paused.`, "Add the missing value(s) and restart."));
    const errs = since(s, DAY, rt.now).filter((a) => a.event === "site.error" || a.event === "site.blog_failed");
    if (errs.length) out.push(f("7.1", "site-error", "warn", `${errs.length} problem(s) talking to krakacoal.com in the last 24 h`, errs.slice(-2).map((a) => a.detail).join(" | "), "If it says login failed, check the KCMAS editor account's email and password on the website's Admin Users page."));
  }
  const auto = s.settings.content?.autoPost ?? [];
  if (auto.length) {                                                 // Facebook and Instagram posting: half set up, or a post that failed
    const miss = [!(rt.env.META_TOKEN || rt.env.META_ADS_TOKEN) && "META_TOKEN", !rt.env.META_PAGE_ID && "META_PAGE_ID", !rt.env.PUBLIC_BASE_URL && "PUBLIC_BASE_URL"].filter(Boolean);
    if (miss.length) out.push(f("7.1", "meta-config", "warn", "Posting by itself is on but cannot post", `${miss.join(", ")} missing in webapp/.env, so approved posts come to you as packages instead.`, "Add the missing value(s) to webapp/.env and restart."));
    if (rt.env.META_TOKEN && !rt.env.META_APP_SECRET) out.push(f("7.1", "meta-secret", "info", "Meta calls are not signed", "META_APP_SECRET is empty. With \"Require app secret\" on in the Meta app, every call is refused.", "Copy the App secret from App settings, Basic into webapp/.env."));
    const failed = since(s, DAY, rt.now).filter((a) => a.event === "content.publish_failed");
    if (failed.length) out.push(f("7.1", "meta-post", "warn", `${failed.length} post(s) to Facebook or Instagram failed in the last 24 h`, failed.slice(-2).map((a) => a.detail).join(" | "), "The package went to you to post by hand. If Meta mentions permissions, generate the KCMAS token again with the Page and Instagram permissions ticked."));
  }
  if (rt.env.WHATSAPP_APP_SECRET || rt.env.WHATSAPP_TOKEN) {          // WhatsApp: the automatic first reply and sending
    const tok = !!rt.env.WHATSAPP_TOKEN, pid = !!rt.env.WHATSAPP_PHONE_NUMBER_ID, yc = !!rt.env.YCLOUD_API_KEY;
    if (tok !== pid) out.push(f("7.1", "wa-config", "warn", "WhatsApp sending half set up", `${tok ? "WHATSAPP_PHONE_NUMBER_ID" : "WHATSAPP_TOKEN"} is missing, so nothing can be sent.`, "Add the missing value to webapp/.env and restart."));
    if (s.settings.waGreet?.on && !(tok && pid) && !yc) out.push(f("7.1", "wa-greet-off", "info", "Automatic first reply is on but cannot send", "Sending is not set up, so new buyers get no automatic reply.", "Connect WhatsApp (npm run whatsapp:setup), or turn the reply off on Settings."));
    for (const b of Object.values(s.buyers ?? {}).filter((x) => x.greetError && !x.greetedAt && rt.now - Date.parse(x.lastSeen) < DAY && !(x.thread ?? []).some((m) => m.from === "owner")))
      out.push(f("7.1", `wa-greet-${b.id}`, "warn", `${b.code} got no first reply`, `The automatic reply failed: ${b.greetError}`, "Reply from your phone within 24 hours of the buyer's message (it also opens the free window for ad leads)."));
    if (s.wa?.lastError && rt.now - Date.parse(s.wa.lastError.slice(0, 16) + ":00Z") < DAY) out.push(f("7.1", "wa-error", "warn", "A WhatsApp message could not be processed", s.wa.lastError, "Check the audit log; the buyer may need to be logged by hand with /lead."));
  }
  const th = trackHealth(s, rt.now);                       // the AIS feed, only while a vessel is tracked
  if (th.live) {
    const a = rt.ais;
    if (!rt.env.AISSTREAM_API_KEY) out.push(f("7.1", "ais-off", "info", `${th.live} vessel(s) tracked, AIS feed off`, "AISSTREAM_API_KEY is not set, so no positions come in. The vessels and last positions are kept.", "Get a free key at aisstream.io, put AISSTREAM_API_KEY=... in webapp/.env and restart."));
    else if (a && a.state !== "connected") out.push(f("7.1", "ais-down", "warn", "AIS feed not connected", `State ${a.state}${a.error ? `: ${a.error}` : ""}. It retries by itself, waiting up to 5 minutes between tries.`, "If it stays down: check the key on aisstream.io and the internet connection, then restart the app."));
    for (const v of th.silent) out.push(f("7.1", `ais-silent-${v.shipmentId}`, "info", `No AIS position for ${v.vessel} in 48 h`, v.last ? `Last seen ${v.last.at.slice(0, 16).replace("T", " ")} UTC. Normal in the open ocean, where land receivers do not reach.` : "No position since it was linked. The MMSI may be wrong.", v.last ? "Nothing to do unless it lasts past the ETA. /vessels shows the last position." : "Check the MMSI with the carrier and /track again."));
  }
  const pend = s.proposals.filter((p) => p.status === "pending" && rt.now - Date.parse(p.createdAt) > 7 * DAY).length;
  if (pend) out.push(f("7.1", "stale-proposals", "info", `${pend} proposal(s) waiting more than 7 days`, "Old proposals may no longer match the facts. Any still open after 21 days is closed by the morning routine.", "Approve, edit or reject them on Today."));
  return out;
}

/** 7.2 */
export function securityChecks(s: Store, rt: Runtime): Finding[] {
  const out: Finding[] = [], recent = since(s, DAY, rt.now);
  const inj = recent.filter((a) => a.event === "ai.flag" && /prompt injection/i.test(a.detail)).length;
  if (inj) out.push(f("7.2", "injection", inj >= 3 ? "critical" : "warn", `${inj} message(s) with signs of prompt injection in 24 h`, "They were kept away from the language model and read by the rules only.", "Check the inquiries marked with a flag. Several from one sender: stop answering that sender."));
  const pairs = recent.filter((a) => a.event === "bot.pair_failed").length;
  if (pairs) out.push(f("7.2", "pairing", pairs >= 5 ? "critical" : "warn", `${pairs} wrong pairing code(s) sent to a bot in 24 h`, "Someone other than you may have found a bot's name. The bots answer only the paired chat.", "If you did not send them, make a new pairing code and keep the bot names private."));
  const viol = recent.filter((a) => a.event === "policy.violation").length;
  if (viol) out.push(f("7.2", "policy", "critical", `${viol} blocked action(s) in 24 h`, "An agent tried an action that is hard-blocked (moving money, signing, disabling the floor).", "Read the entries on the Audit page."));
  if (!rt.env.CONTACT_KEY) out.push(f("7.2", "contact-key", "info", "Buyer numbers are sealed with a key stored next to the data", "CONTACT_KEY is not set, so a key file was made beside the data file. Losing that file means the sealed numbers cannot be read.", "Set CONTACT_KEY in .env and keep a copy of it somewhere safe."));
  const wrong = recent.filter((a) => a.event === "login.failed").length;
  if (wrong >= 5) out.push(f("7.2", "login-failed", wrong >= 25 ? "critical" : "warn", `${wrong} wrong password(s) on the login page in 24 h`, "Each visitor gets a few tries, then has to wait, so guessing leads nowhere fast.", "If it was not you: set a new password with \"Forgot password?\" on the login page, and make sure APP_PASSWORD is long."));
  const stuck = recent.filter((a) => a.event === "login.problem").at(-1);
  if (stuck) out.push(f("7.2", "login-problem", "warn", "Signing in with a website account did not work", stuck.detail, "Run npm run doctor: it checks the key and the website. The emergency password works meanwhile."));
  const door = authSetup(rt.env);
  if (!door.on) out.push(f("7.2", "app-password", "info", "No login", "KCMAS answers only on the computer it runs on, and stays closed on any web address.", "To open it on another device, run npm run login:setup and restart."));
  else if (!door.website) out.push(f("7.2", "app-password", "info", "One password for everybody", "The login uses APP_PASSWORD only, so the audit log cannot say who approved something.", "Run npm run login:setup to sign in with the website's admin accounts."));
  return out;
}

/** 7.3 */
export function integrityChecks(s: Store, rt: Runtime, st: ReliabilityState): Finding[] {
  const out: Finding[] = [];
  out.push(auditIntact(s) ? f("7.3", "audit-chain", "ok", "Audit trail intact", `${s.audit.length} entries, hash chain verified.`)
    : f("7.3", "audit-chain", "critical", "Audit trail broken", "An audit entry was changed or removed after it was written.", "Do not edit data/store.json by hand. Compare with the latest backup to find the change."));
  const prod = new Set(s.products.map((p) => p.id)), ord = new Set(s.orders.map((o) => o.id));
  const bad = [...s.orders.filter((o) => !prod.has(o.productId)).map((o) => `${o.id} has no product ${o.productId}`), ...s.invoices.filter((i) => !ord.has(i.orderId)).map((i) => `${i.id} has no order ${i.orderId}`), ...s.shipments.filter((x) => !ord.has(x.orderId)).map((x) => `${x.id} has no order ${x.orderId}`)];
  if (bad.length) out.push(f("7.3", "links", "warn", `${bad.length} record(s) point to something that does not exist`, bad.slice(0, 5).join("; "), "Fix the record on its page, or restore from a backup."));
  const age = st.lastBackup ? (rt.now - Date.parse(st.lastBackup)) / DAY : Infinity;
  if (age > 2) out.push(f("7.3", "backup", "warn", age === Infinity ? "No backup yet" : `Last backup ${Math.floor(age)} days ago`, "The data file is copied once a day to data/backups (7 days kept) while the app runs.", "Keep the app running, or copy data/store.json somewhere safe yourself."));
  return out;
}

/** 7.4: reads the file written by `npm run guard` (tests, build, dependency audit). */
export interface GuardResult { t: string; commit?: string; tests: { ok: boolean; pass?: number; fail?: number }; build: { ok: boolean }; audit: { ok: boolean; high?: number; critical?: number } }
export function releaseChecks(rt: Runtime): Finding[] {
  let g: GuardResult | null = null;
  try { g = JSON.parse(fs.readFileSync(rt.guardFile ?? path.join(path.dirname(dataFile()), "release-guard.json"), "utf8")) as GuardResult; } catch { /* never run */ }
  if (!g) return [f("7.4", "never", "info", "Release guard has not run on this copy", "Tests, build and the dependency audit have no recorded result here.", "Run npm run guard before a demo or a deployment.")];
  const age = (rt.now - Date.parse(g.t)) / DAY, out: Finding[] = [];
  const parts = [`tests ${g.tests.ok ? "passed" : "FAILED"}${g.tests.pass !== undefined ? ` (${g.tests.pass} pass, ${g.tests.fail ?? 0} fail)` : ""}`, `build ${g.build.ok ? "ok" : "FAILED"}`, `dependencies ${g.audit.ok ? "no high or critical advisories" : `${g.audit.critical ?? 0} critical, ${g.audit.high ?? 0} high`}`];
  const lvl: Level = !g.tests.ok || !g.build.ok ? "critical" : !g.audit.ok ? "warn" : age > 14 ? "info" : "ok";
  out.push(f("7.4", "last-run", lvl, `Last guard run ${g.t.slice(0, 10)}${g.commit ? ` (${g.commit.slice(0, 7)})` : ""}`, parts.join("; "), lvl === "ok" ? undefined : lvl === "info" ? "Run npm run guard again; the last result is old." : "Do not deploy this version. Fix what failed, then run npm run guard again."));
  return out;
}

/** 7.5 */
export function modelChecks(rt: Runtime, log: AiCall[] = aiLog()): Finding[] {
  const cfg = aiConfig(rt.env), out: Finding[] = [];
  if (!cfg) return [f("7.5", "offline", "info", "No language model connected", "Everything runs on rules. Translation, Arabic reading and reply drafts are off.", "Set AI_PROVIDER=plan in .env to use your own subscription (npm run doctor checks it), or AI_BASE_URL, AI_MODEL and AI_API_KEY for another provider.")];
  const paused = modelPausedUntil(rt.now);
  if (paused) return [f("7.5", "paused", "info", `Model paused until ${paused.slice(0, 16).replace("T", " ")} UTC`, "You approved a pause. Every model call falls back to rules until then.", "Send /model on to Bot Operasi to turn it back on earlier.")];
  if (planOn(rt.env)) {
    const p = planPaused(rt.now), use = planUsage(), caps = planCaps(), setup = /sign|log ?in|authenticat|api key/i.test(p?.why ?? "") || /not installed|too old/.test(use.lastError ?? "") && !use.lastOk?.startsWith(use.date);
    if (setup) return [f("7.5", "plan-setup", "warn", "Your plan is not connected on this machine", `${p?.why || use.lastError}. Every agent uses its rules until then.`, "In a terminal: npm run doctor. It says what to do, usually signing in once.")];
    if (p) return [f("7.5", "plan-limit", "info", `Your plan's usage limit is reached; it resumes ${p.until.slice(0, 16).replace("T", " ")} UTC`, `${p.why}. Agents use their rules${cfg.backup ? " or the backup model" : ""} until then; nothing is lost.`)];
    if (use.calls >= caps.calls) return [f("7.5", "plan-cap", "info", `Today's cap of ${caps.calls} plan calls is used`, "Agents use their rules until midnight.", "Raise AI_PLAN_DAILY_CALLS in .env if this happens often.")];
  }
  const day = log.filter((c) => rt.now - Date.parse(c.t) < DAY), u = aiUsage(day);
  if (u.calls >= 5 && u.failureRate > 0.2) out.push(f("7.5", "failures", u.failureRate > 0.5 ? "critical" : "warn", `${Math.round(u.failureRate * 100)}% of model calls failed in 24 h`, `${u.failures} of ${u.calls}. The app fell back to rules each time. Last error: ${day.filter((c) => !c.ok).at(-1)?.error ?? "unknown"}.`, "Check the API key, the model name and the provider's status page."));
  if (u.calls >= 5 && u.p95ms > 20000) out.push(f("7.5", "latency", "warn", `Slow model: 95% of calls under ${Math.round(u.p95ms / 1000)} s`, "Buyer cards on Telegram arrive late.", "Use a faster model for the reader role (AI_MODEL_READER)."));
  const budget = Number(rt.env.AI_DAILY_BUDGET_USD || 0);
  if (budget > 0 && u.costUsd >= 0.8 * budget) out.push(f("7.5", "budget", u.costUsd >= budget ? "critical" : "warn", `Model spend USD ${u.costUsd.toFixed(2)} of USD ${budget} today`, "Estimated from token counts and the prices in .env.", "Move the reader and writer roles to cheaper models, or raise AI_DAILY_BUDGET_USD."));
  const w = endpointFor(cfg, "writer"), r = endpointFor(cfg, "reviewer");
  if (w.model === r.model && w.baseUrl === r.baseUrl) out.push(f("7.5", "same-reviewer", "info", "The reviewer is the same model as the writer", "A model tends to miss its own mistakes.", "Set AI_MODEL_REVIEWER (and AI_BASE_URL_REVIEWER) to a model from another family."));
  if (!out.length) out.push(f("7.5", "ok", "ok", "Model calls healthy", u.calls ? `${u.calls} call(s) in 24 h, ${u.failures} failed, USD ${u.costUsd.toFixed(2)}.` : "No calls in the last 24 h."));
  return out;
}

const RANK: Record<Level, number> = { critical: 0, warn: 1, info: 2, ok: 3 };
/** One full check. Returns the findings and the ones that are new today at warn or critical (to report once). Writes the report into the store. */
export function runReliability(s: Store, rt: Runtime): { findings: Finding[]; fresh: Finding[]; verified: Verified[] } {
  const st: ReliabilityState = (s.reliability ??= { findings: [], reported: {} });
  if (rt.backupDir !== "") backup(st, rt);
  const findings = [...healthChecks(s, rt), ...securityChecks(s, rt), ...integrityChecks(s, rt, st), ...releaseChecks(rt), ...modelChecks(rt)].sort((a, b) => RANK[a.level] - RANK[b.level]);
  const today = new Date(rt.now).toISOString().slice(0, 10);
  const fresh = findings.filter((x) => (x.level === "warn" || x.level === "critical") && st.reported[x.key] !== today);
  for (const x of fresh) { st.reported[x.key] = today; audit(s, `Division 7 (${UNITS[x.unit]})`, "reliability.alert", `${x.level}: ${x.title}`); }
  const verified: Verified[] = [];
  for (const [key, v] of Object.entries(st.verify ?? {})) {
    if (rt.now - Date.parse(v.at) < VERIFY_AFTER_MS) continue;
    const still = findings.find((x) => x.key === key && (x.level === "warn" || x.level === "critical"));
    verified.push({ key, fixId: v.fixId, ok: !still, title: still?.title ?? key });
    audit(s, "Division 7", still ? "reliability.fix_failed" : "reliability.fixed", `${key} after ${v.fixId}${still ? `: still ${still.level}, ${still.title}` : ""}`);
    delete st.verify![key];
  }
  for (const k of Object.keys(st.reported)) if (st.reported[k] < new Date(rt.now - 7 * DAY).toISOString().slice(0, 10)) delete st.reported[k];
  st.findings = findings; st.lastRun = new Date(rt.now).toISOString();
  return { findings, fresh, verified };
}

/** Daily copy of the data file, 7 kept. Copying is the only file this division writes. force: an approved "back up now" repair. */
export function backup(st: ReliabilityState, rt: Pick<Runtime, "now" | "backupDir">, force = false) {
  const today = new Date(rt.now).toISOString().slice(0, 10);
  if (!force && st.lastBackup?.slice(0, 10) === today) return;
  try {
    const src = dataFile(); if (!fs.existsSync(src)) return;
    const dir = rt.backupDir ?? path.join(path.dirname(src), "backups"); fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(src, path.join(dir, `store-${today}.json`));
    for (const old of fs.readdirSync(dir).filter((n) => /^store-\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort().slice(0, -7)) fs.rmSync(path.join(dir, old));
    st.lastBackup = new Date(rt.now).toISOString();
  } catch { /* read-only disk: the integrity check reports the missing backup */ }
}

export const summary = (fs_: Finding[]) => ({ critical: fs_.filter((x) => x.level === "critical").length, warn: fs_.filter((x) => x.level === "warn").length, info: fs_.filter((x) => x.level === "info").length, ok: fs_.filter((x) => x.level === "ok").length });
