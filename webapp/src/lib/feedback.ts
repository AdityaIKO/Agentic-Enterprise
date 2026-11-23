/** Owner feedback: how the agents learn from "no" and from the owner's own edits.
 *  Three kinds of evidence are logged per agent: a rejection with its reason, a draft the owner edited before approving, and a Leads bot
 *  suggestion the owner changed before sending (or sent as it was). Repeated evidence becomes a candidate rule; a candidate does nothing
 *  until the owner confirms it. Confirmed rules and a few recent corrections go into that agent's brief (see agents/briefs.ts).
 *  Learning is counting and comparing words, so every rule says what it came from; nothing here is a model's guess. */
import type { Proposal, Store } from "./types";
import { audit, uid } from "./store";

import { REJECT_CODES, codeLabel, editableText, type RejectCode } from "./feedback-shared";
export { REJECT_CODES, codeLabel, editableText, type RejectCode };

export interface Feedback {
  id: string; t: string; agent: string;
  kind: "rejected" | "edited" | "sent_diff" | "sent_as_is" | "redraft_approved";
  proposalId?: string; buyerId?: string; code?: RejectCode; text?: string;
  before?: string; after?: string; similarity?: number;
}
export interface AgentRule {
  id: string; agent: string; rule: string; basis: string;
  key: string;                 // what produced it, so the same evidence updates one candidate instead of making new ones
  status: "candidate" | "active" | "dismissed";
  evidence: string[]; createdAt: string; decidedAt?: string;
}

const STOP = new Set("the and for you your our with this that from are have has was were will would can could please thank thanks dear regards best kind also just very more less about into than then them they their there here what when which who how not but all any some its it's i'm we're you're dan yang untuk dengan ini itu kami anda".split(" "));
const words = (t: string) => (t.toLowerCase().match(/[\p{L}][\p{L}'-]{2,}/gu) ?? []).filter((w) => !STOP.has(w));
export function similarity(a: string, b: string): number {
  const A = new Set(words(a)), B = new Set(words(b)); if (!A.size && !B.size) return 1;
  let i = 0; for (const w of A) if (B.has(w)) i++;
  return i / (A.size + B.size - i);
}
/** Words the owner removed from, or added to, a draft (numbers and short words ignored). */
export function wordDiff(before: string, after: string) {
  const A = new Set(words(before)), B = new Set(words(after));
  return { removed: [...A].filter((w) => !B.has(w)), added: [...B].filter((w) => !A.has(w)) };
}
const norm = (t: string) => t.replace(/\s+/g, " ").trim().toLowerCase();

export function recordFeedback(s: Store, f: Omit<Feedback, "id" | "t"> & { t?: string }): Feedback {
  const e: Feedback = { ...f, id: uid("FB"), t: f.t ?? new Date().toISOString(), text: f.text?.slice(0, 600), before: f.before?.slice(0, 3000), after: f.after?.slice(0, 3000) };
  (s.feedback ??= []).push(e);
  if (s.feedback.length > 1000) s.feedback.splice(0, s.feedback.length - 1000);
  mineRules(s, e.agent);
  return e;
}

/** What the owner did with a Leads bot suggestion: sent it as it was, changed it, or wrote his own. Returns the entry, or null if there was no recent suggestion. */
export function recordSent(s: Store, buyerId: string, sent: string, now = Date.now()): Feedback | null {
  const b = s.buyers?.[buyerId]; const sug = b?.suggestion;
  if (!b || !sug || now - Date.parse(sug.t) > 3 * 86400000) return null;
  b.suggestion = undefined;
  if (norm(sug.text) === norm(sent)) return recordFeedback(s, { agent: "Reply assistant", kind: "sent_as_is", buyerId, after: sent, similarity: 1 });
  return recordFeedback(s, { agent: "Reply assistant", kind: "sent_diff", buyerId, before: sug.text, after: sent, similarity: Math.round(similarity(sug.text, sent) * 100) / 100 });
}

const DAYS = 90, MIN = 2;
/** Turns repeated feedback for one agent into candidate rules. Three patterns, each needing at least two pieces of evidence in 90 days:
 *  the same rejection reason; a word the owner keeps deleting; drafts the owner keeps cutting by a third or more. */
export function mineRules(s: Store, agent: string, now = Date.now()): AgentRule[] {
  const recent = (s.feedback ?? []).filter((f) => f.agent === agent && now - Date.parse(f.t) < DAYS * 86400000);
  const out: AgentRule[] = [];
  const put = (key: string, rule: string, basis: string, ev: Feedback[]) => {
    const rules = (s.agentRules ??= []), old = rules.find((r) => r.agent === agent && r.key === key);
    if (old) { if (old.status === "candidate") { old.rule = rule; old.basis = basis; old.evidence = ev.map((x) => x.id); } return; }
    const r: AgentRule = { id: uid("RU"), agent, key, rule, basis, status: "candidate", evidence: ev.map((x) => x.id), createdAt: new Date(now).toISOString() };
    rules.push(r); out.push(r); audit(s, "feedback", "rule.candidate", `${agent}: ${rule}`);
  };
  // 1. the same reason, given at least twice with words
  const rej = recent.filter((f) => f.kind === "rejected" && f.code && f.code !== "timing");
  for (const c of new Set(rej.map((f) => f.code!))) {
    const ev = rej.filter((f) => f.code === c); if (ev.length < MIN) continue;
    const said = ev.filter((f) => f.text?.trim()).map((f) => f.text!.trim());
    put(`reject:${c}`, said.length ? said[said.length - 1] : `Check ${codeLabel(c).toLowerCase()} more carefully before proposing.`,
      `You rejected ${ev.length} drafts for "${codeLabel(c)}"${said.length > 1 ? `; you also said: ${said.slice(0, -1).slice(-2).map((x) => `"${x.slice(0, 80)}"`).join(", ")}` : ""}.`, ev);
  }
  // 2. a word the owner keeps deleting; 3. drafts the owner keeps cutting
  const edits = recent.filter((f) => (f.kind === "edited" || f.kind === "sent_diff") && f.before && f.after && (f.similarity ?? similarity(f.before, f.after)) >= 0.3);
  const cut = new Map<string, Feedback[]>();
  for (const f of edits) for (const w of wordDiff(f.before!, f.after!).removed) cut.set(w, [...(cut.get(w) ?? []), f]);
  for (const [w, ev] of cut) if (ev.length >= MIN && !edits.some((f) => wordDiff(f.before!, f.after!).added.includes(w)))
    put(`cut:${w}`, `Avoid the word "${w}".`, `You deleted "${w}" from ${ev.length} drafts and never added it back.`, ev);
  const shorter = edits.filter((f) => f.after!.length <= f.before!.length * 0.67);
  if (shorter.length >= MIN) {
    const pct = Math.round(100 * (1 - shorter.reduce((a, f) => a + f.after!.length / f.before!.length, 0) / shorter.length));
    put("shorter", `Keep it shorter: about ${pct}% shorter than you would write it.`, `You cut ${shorter.length} drafts by ${pct}% on average.`, shorter);
  }
  return out;
}

export function decideRule(s: Store, id: string, decision: "active" | "dismissed", actor = "owner"): AgentRule {
  const r = (s.agentRules ?? []).find((x) => x.id === id); if (!r) throw new Error("rule not found");
  r.status = decision; r.decidedAt = new Date().toISOString();
  audit(s, actor, decision === "active" ? "rule.confirmed" : "rule.dismissed", `${r.agent}: ${r.rule}`);
  return r;
}
export const activeRules = (s: Pick<Store, "agentRules">, agent: string) => (s.agentRules ?? []).filter((r) => r.agent === agent && r.status === "active");
export const candidateRules = (s: Pick<Store, "agentRules">) => (s.agentRules ?? []).filter((r) => r.status === "candidate");

/** Recent corrections the owner made by hand, newest first: what the agent wrote and what the owner made of it. */
export function examplesFor(s: Pick<Store, "feedback">, agent: string, n = 3) {
  return (s.feedback ?? []).filter((f) => f.agent === agent && (f.kind === "edited" || f.kind === "sent_diff") && f.before && f.after && (f.similarity ?? 0.3) >= 0.3)
    .slice(-n).reverse().map((f) => ({ before: f.before!, after: f.after! }));
}
