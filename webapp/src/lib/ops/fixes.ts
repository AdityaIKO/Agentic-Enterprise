/** Division 7 repairs: alert, explain, and fix only with the owner's approval.
 *  1. A check finds a warning or a critical problem (agents/reliability.ts).
 *  2. The thinker model (the role for rare, harder reasoning) reads the finding and the repairs allowed for it, and returns the likely cause,
 *     a plain explanation, and which repair to propose. It can only pick from the list below, or "none"; anything else fails validation and
 *     the rule-based choice is used. Without a model the rules pick the repair.
 *  3. The repair becomes a proposal (action "system_fix"): Today page and an Approve / Reject card in Bot Operasi.
 *  4. On approval, governance.decide runs it (applyFix). About a minute later the next check says whether the problem is gone.
 *  The list is deliberately narrow. Nothing here edits code, deploys, sets or reads secrets, restores data, or touches the audit log or
 *  business records: those stay with the owner and the developers, and their findings are reported as notes. */
import { spawn } from "node:child_process";
import type { Proposal, Store } from "../types";
import { audit, propose } from "../store";
import { aiJson, obj, str, oneOf, setModelPause, type AiConfig, type Transport } from "../ai/gateway";
import { backup, UNITS, type Finding } from "../agents/reliability";
import { withBrief } from "../agents/briefs";

/** Side effects outside the data file. Replaced in tests. Each runs after the approval has been saved. */
export interface Effects { restartScheduler(): void; restartBot(name: "content" | "leads" | "ops"): void; rerunRoutines(): void; runGuard(): void }
const later = (fn: () => unknown) => { const t = setTimeout(() => { void Promise.resolve().then(fn).catch(() => undefined); }, 50); t.unref?.(); };
export const realEffects: Effects = {
  restartScheduler: () => later(async () => (await import("../scheduler")).startScheduler()),
  restartBot: (name) => later(async () => {
    const all = (globalThis as unknown as { __bots?: Record<string, { running: boolean }> }).__bots; if (all?.[name]) all[name].running = false;   // the old loop ends after its current poll
    if (name === "content") (await import("../content/telegram")).startTelegram();
    else if (name === "leads") (await import("../leads/bot")).startLeadsBot();
    else (await import("./bot")).startOpsBot();
  }),
  rerunRoutines: () => later(async () => (await import("../scheduler")).runAllNow()),
  runGuard: () => later(() => { const c = spawn("npm", ["run", "guard"], { cwd: process.cwd(), detached: true, stdio: "ignore", shell: process.platform === "win32" }); c.unref(); }),
};
let fx: Effects = realEffects;
export const setEffects = (e: Effects) => { fx = e; };

export interface FixDef { id: string; title: string; changes: string; undo: string; fits: (f: Finding) => boolean; run: (s: Store, f: Finding | undefined, now: number) => string }
const midnight = (now: number) => { const d = new Date(now); d.setHours(24, 0, 0, 0); return d.toISOString(); };
export const FIXES: FixDef[] = [
  { id: "restart_scheduler", title: "Start the scheduler again", changes: "Starts the in-process timer for the daily routines and these checks. Changes no data.", undo: "Nothing to undo; ROUTINES=off in .env keeps it off for good.",
    fits: (f) => f.key === "7.1:scheduler", run: () => { fx.restartScheduler(); return "scheduler start requested"; } },
  { id: "restart_bot", title: "Restart the bot's polling loop", changes: "Starts the bot's message loop again with the token already in .env. Pairing and chats stay as they are.", undo: "Nothing to undo.",
    fits: (f) => f.key.startsWith("7.1:bot-"), run: (_s, f) => { const n = (f?.key.slice("7.1:bot-".length) ?? "") as "content" | "leads" | "ops"; if (!["content", "leads", "ops"].includes(n)) return "no bot named"; fx.restartBot(n); return `${n} bot restart requested`; } },
  { id: "rerun_routines", title: "Run the daily routines again", changes: "Runs the four daily routines once more. Each only reads, raises notices or files proposals.", undo: "Reject any proposal they file that you do not want.",
    fits: (f) => f.key === "7.1:routines", run: () => { fx.rerunRoutines(); return "routines run requested"; } },
  { id: "clear_pair_codes", title: "Cancel all open pairing codes", changes: "Unused pairing codes of all three bots stop working. Chats already paired stay paired.", undo: "Make a new code on the Settings, Customers or Content page when you need one.",
    fits: (f) => f.key === "7.2:pairing", run: (s) => {
      if (s.settings.leadsBot) s.settings.leadsBot = { ...s.settings.leadsBot, pairCode: undefined };
      if (s.settings.opsBot) s.settings.opsBot = { ...s.settings.opsBot, pairCode: undefined };
      const c = s.settings.content as { telegram?: { pairCode?: string } } | undefined; if (c?.telegram) c.telegram = { ...c.telegram, pairCode: undefined };
      return "open pairing codes cancelled"; } },
  { id: "backup_now", title: "Make a backup now", changes: "Copies the data file to data/backups. The oldest copy beyond 7 is removed.", undo: "Nothing to undo.",
    fits: (f) => f.key === "7.3:backup", run: (s, _f, now) => { const st = (s.reliability ??= { findings: [], reported: {} }); backup(st, { now }, true); return st.lastBackup ? "backup written" : "backup could not be written (read-only disk?)"; } },
  { id: "run_guard", title: "Run the release guard again", changes: "Runs tests, a build into .next-guard and the dependency audit in the background (a few minutes). The running app is not touched.", undo: "Nothing to undo.",
    fits: (f) => f.unit === "7.4", run: () => { fx.runGuard(); return "release guard started"; } },
  { id: "pause_model", title: "Pause the language model", changes: "Every model call falls back to rules (no translation, no reply drafts) until the time shown. Stops failing or costly calls.", undo: "Send /model on to Bot Operasi.",
    fits: (f) => ["7.5:failures", "7.5:latency", "7.5:budget"].includes(f.key), run: (s, f, now) => {
      const until = f?.key === "7.5:budget" ? midnight(now) : new Date(now + 2 * 3600000).toISOString();
      s.settings.aiPausedUntil = until; setModelPause(until); return `model paused until ${until.slice(0, 16).replace("T", " ")} UTC`; } },
];
export const fixesFor = (f: Finding) => FIXES.filter((x) => x.fits(f));

export interface Diagnosis { cause: string; explanation: string; fixId: string | null; byModel: boolean }
/** The thinker model's reading of one finding. Only the fixes allowed for it can be chosen. */
export async function diagnose(f: Finding, o: { cfg?: AiConfig | null; transport?: Transport } = {}): Promise<Diagnosis> {
  const allowed = fixesFor(f), rule: Diagnosis = { cause: f.detail, explanation: `${f.title}. ${f.detail}`, fixId: allowed[0]?.id ?? null, byModel: false };
  if (!allowed.length && f.level !== "critical") return rule;
  const ids = [...allowed.map((x) => x.id), "none"];
  const r = await aiJson<{ cause: string; explanation: string; fixId: string } | null>("reliability.diagnose", {
    system: withBrief("Division 7", ["You are the reliability supervisor of a small export company's agent software. A health or security check reported a problem.",
      "Explain it to the owner, who is not a programmer, in two or three short sentences: what is wrong and what it means for the business.",
      "Give the most likely cause in one sentence. Do not guess beyond the facts given.",
      `Choose the repair to propose from this list only, or "none" if none of them would help: ${allowed.map((x) => `${x.id} (${x.title}: ${x.changes})`).join("; ") || "no repairs available"}.`,
      'Return JSON only: {"cause": text, "explanation": text, "fixId": one of the ids or "none"}'].join("\n")),
    user: `Unit: ${f.unit} ${UNITS[f.unit]}\nLevel: ${f.level}\nFinding: ${f.title}\nDetail: ${f.detail}${f.suggest ? `\nUsual advice: ${f.suggest}` : ""}`,
    validate: (x) => obj<{ cause: string; explanation: string; fixId: string }>({ cause: str(400), explanation: str(800), fixId: oneOf(...ids) })(x),
    fallback: null, role: "thinker", cfg: o.cfg, transport: o.transport,
  }).catch(() => ({ value: null }));
  if (!r.value) return rule;
  return { cause: r.value.cause, explanation: r.value.explanation, fixId: r.value.fixId === "none" ? null : r.value.fixId, byModel: true };
}

const pendingFor = (s: Store, key: string) => s.proposals.find((p) => p.status === "pending" && (p.action.data as { key?: string })?.key === key);
/** Files one proposal per new finding: a repair when one fits, otherwise a note for critical findings. Returns them by finding key. */
export function proposeFixes(s: Store, found: { f: Finding; d: Diagnosis }[]): Record<string, Proposal> {
  const out: Record<string, Proposal> = {};
  for (const { f, d } of found) {
    if (pendingFor(s, f.key)) continue;
    const fix = d.fixId ? FIXES.find((x) => x.id === d.fixId && x.fits(f)) : undefined;
    const agent = `Division 7 (${UNITS[f.unit]})`, by = d.byModel ? "diagnosis by the thinker model" : "diagnosis by rules";
    if (fix) out[f.key] = propose(s, { agent, title: `Repair: ${fix.title}`, summary: `${f.level === "critical" ? "Critical" : "Warning"}: ${f.title}. Likely cause: ${d.cause} Approving does this: ${fix.changes} Undo: ${fix.undo}`, detail: `${d.explanation}\n\n(${by})`, action: { type: "system_fix", data: { key: f.key, fixId: fix.id } }, level: 2 });
    else if (f.level === "critical") out[f.key] = propose(s, { agent, title: `Check: ${f.title}`, summary: `${d.cause}${f.suggest ? ` Suggested: ${f.suggest}` : ""} No automatic repair exists for this; it needs you or a developer.`, detail: `${d.explanation}\n\n(${by})`, action: { type: "note", data: { key: f.key } }, level: 2 });
  }
  return out;
}

/** Runs an approved repair. Called only from governance.decide. Records it for verification at the next check. */
export function applyFix(s: Store, key: string, fixId: string, now = Date.now()): string {
  const fix = FIXES.find((x) => x.id === fixId); if (!fix) return "unknown repair: nothing done";
  const f = s.reliability?.findings.find((x) => x.key === key);
  if (f && !fix.fits(f)) return "this repair does not fit the finding: nothing done";
  const msg = fix.run(s, f, now);
  const st = (s.reliability ??= { findings: [], reported: {} }); (st.verify ??= {})[key] = { fixId, at: new Date(now).toISOString() };
  audit(s, "Division 7", "system_fix.applied", `${key}: ${fix.title} (${msg})`);
  return msg;
}
