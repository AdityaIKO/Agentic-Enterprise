/** One redraft after a rejection. The agent that wrote the draft gets the owner's reason and tries once more; the new version is a new proposal.
 *  A redraft is never redrafted again. Rewriting text needs the writer model, run with the owning agent's brief; without a model, or when the
 *  reason is "not now", nothing is redrafted and the rejected proposal says why. Code checks the redraft the same way as any draft:
 *  numbers must come from the old draft or the owner's reason, claims must be verified, and the playbook's hard rules apply. */
import type { Proposal, Store } from "./types";
import { load, propose, transact, audit } from "./store";
import { aiJson, aiConfig, obj, str, type AiConfig, type Transport } from "./ai/gateway";
import { withBrief } from "./agents/briefs";
import { editableText, codeLabel } from "./feedback";
import { claimsCheck } from "./agents/marketing";
import { checkDraft, loadFacts } from "./leads/playbook";

export interface RedraftResult { proposal?: Proposal; note: string }
const nums = (t: string) => new Set((t.match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => n.replace(/[.,]/g, "")));

const SYSTEM = [
  "The owner rejected your draft and said why. Write it again, fixing exactly that.",
  "Keep the same purpose, recipient and language as the original. Change only what the reason asks for, and keep it as short as the original or shorter.",
  "Keep every number, price, date and specification exactly as in the original, unless the owner's reason gives a new one; then use the owner's.",
  "Do not add claims, certifications, capacities, promises or numbers. Do not use em dashes.",
  'Return JSON only: {"text": the new draft, "changed": one sentence on what you changed}',
].join("\n");

const note = (s: Store, p: Proposal, text: string) => { p.redraftNote = text; audit(s, p.agent, "redraft.skipped", `${p.id}: ${text}`); };

export async function redraftAfterReject(id: string, o: { cfg?: AiConfig | null; transport?: Transport } = {}): Promise<RedraftResult> {
  const s0 = load(), p = s0.proposals.find((x) => x.id === id);
  if (!p) return { note: "Proposal not found." };
  const why = (text: string): RedraftResult => { transact((s) => { const q = s.proposals.find((x) => x.id === id); if (q) note(s, q, text); }); return { note: text }; };
  if (p.status !== "rejected") return { note: "Only a rejected proposal is redrafted." };
  if (p.redraftId) return { note: `Already redrafted as ${p.redraftId}.` };
  if (p.redraftOf) return why("This was already the redraft, so it stops here. Edit and approve, or ask the agent for a new one.");
  const before = editableText(p);
  if (before === undefined) return why("Not redrafted: this kind of proposal has no text to rewrite. Its agent makes a new one when you ask.");
  const r = p.reason ?? { code: "other" as const };
  if (r.code === "timing") return why("Not redrafted: you said not now. The agent proposes again when the time is right.");
  if (r.code === "price" && !/\d/.test(r.text ?? "")) return why("Not redrafted: prices and terms are yours, and your reason gave no new figure. Edit and approve the next one with the right price.");
  const cfg = o.cfg === undefined ? aiConfig() : o.cfg;
  if (!cfg) return why("Not redrafted: no language model is connected. Next time use Edit and approve, or connect a model.");

  const m = await aiJson<{ text: string; changed: string } | null>(`redraft.${p.action.type}`, {
    system: withBrief(p.agent, SYSTEM, s0), level: "normal", effort: "medium", cfg, transport: o.transport, fallback: null,
    user: `Original draft:\n${before}\n\nThe owner rejected it. Reason: ${codeLabel(r.code)}${r.text ? `. In his words: ${r.text}` : ""}`,
    validate: obj<{ text: string; changed: string }>({ text: str(6000), changed: str(300) }),
  }).catch(() => ({ value: null }));
  if (!m.value || !m.value.text.trim()) return why("Not redrafted: the model gave no usable text. Edit and approve the next one, or try again later.");

  let text = m.value.text.trim();
  const allowed = new Set([...nums(before), ...nums(r.text ?? "")]), invented = [...nums(text)].filter((n) => !allowed.has(n));
  if (invented.length) return why(`Redraft held back: it had numbers that were neither in the draft nor in your reason (${invented.slice(0, 4).join(", ")}).`);
  const pc = checkDraft(text, { buyerText: "", ownerText: r.text, facts: loadFacts() }); text = pc.fixed ?? text;
  if (pc.block.length) return why(`Redraft held back by the playbook: ${pc.block.join("; ")}.`);
  const cc = /outreach|publish|quote/.test(p.action.type) ? claimsCheck(text, s0.settings) : { ok: true, flags: [] as string[] };

  const made = transact((s) => {
    const q = s.proposals.find((x) => x.id === id)!; if (q.redraftId) return null;
    const data = { ...(q.action.data as Record<string, unknown>) }; if (q.action.type === "follow_up") data.text = text;
    const np = propose(s, { agent: q.agent, level: q.level, title: `Redraft: ${q.title.replace(/^Redraft: /, "")}`,
      summary: `You rejected ${q.id} (${codeLabel(r.code)}${r.text ? `: "${r.text.slice(0, 120)}"` : ""}). Changed: ${m.value!.changed}${cc.ok ? "" : ` Claims check FLAGGED: ${cc.flags.join(", ")}.`}${pc.warn.length ? ` Check: ${pc.warn.join("; ")}.` : ""} This is the only redraft.`,
      detail: text, action: { type: q.action.type, data } });
    np.redraftOf = q.id; q.redraftId = np.id; q.redraftNote = `Redrafted as ${np.id}: ${m.value!.changed}`;
    return np;
  });
  return made ? { proposal: made, note: `Redrafted as ${made.id}: ${m.value.changed}` } : { note: "Already redrafted." };
}
