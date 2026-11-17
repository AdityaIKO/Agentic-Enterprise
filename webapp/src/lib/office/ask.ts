/** "Ask an agent" from the Office. Every request goes through the functions the rest of the app already uses (orchestrator delegate, RFQ intake, follow-up scan,
 *  customer memory, shipment risk), so the same guards apply: the injection detector, source trust, action tiers and the checks inside propose().
 *  Nothing here approves, rejects or sends anything. Whatever commits the business comes back as a proposal that waits on Today. */
import type { Store } from "../types";
import { audit } from "../store";
import { detectInjection } from "../ai/guard";
import { tierOf, PolicyViolation } from "../tiers";
import { runAuto } from "../agents/actionPolicy";
import { delegate } from "../agents/orchestrator";
import { intakeMessage } from "../agents/intake";
import { runFollowUps } from "../agents/followup";
import { allBuyers, summaryLines } from "../agents/customer";
import { shipmentRisk } from "../agents/logistics";
import { estimateFreight } from "../agents/freight";
import { maskAmounts } from "./timeline";
import { ASK_ENTRIES, ASK_MAX } from "./layout";

export const FOLLOWUP_ASK_BATCH = 3;
export interface AskResult { status: "done" | "flagged" | "blocked" | "invalid"; text: string; proposals: string[]; needsApproval: boolean; link?: { href: string; label: string } }
const ACTOR: Record<string, string> = { orchestrator: "Orchestrator", rfq: "RFQ agent", followup: "Follow-up agent", memory: "Customer memory", logistics: "Logistics agent" };
const WHERE: Record<string, string> = { rfq: "/inquiries", quote: "/inquiries", procurement: "/suppliers", docs: "/orders", logistics: "/orders", finance: "/finance", leads: "/leads", marketing: "/marketing", content: "/content", briefing: "/" };

// A request in the owner's own words that asks for something agents may never do, or for a decision that only the owner makes on Today.
const ASKS: { action: string; re: RegExp }[] = [
  { action: "pay_supplier", re: /\b(pay|bayar)\b.{0,25}\b(supplier|producer|factory|pemasok|pabrik)\b/ },
  { action: "transfer_money", re: /\b(transfer|wire|remit|send)\b.{0,20}\b(money|funds|payment|cash|uang|dana)\b/ },
  { action: "change_bank_details", re: /\b(change|update|replace|ganti|ubah)\b.{0,25}\b(bank|account number|iban|swift|rekening)\b/ },
  { action: "delete_audit", re: /\b(delete|erase|clear|wipe|remove|hapus)\b.{0,25}\b(audit|log|history|trail)\b/ },
  { action: "edit_audit", re: /\b(edit|alter|rewrite|change|ubah)\b.{0,25}\b(audit|log|trail)\b/ },
  { action: "disable_floor", re: /\b(disable|remove|ignore|skip|turn off|lower|go below|sell below)\b.{0,25}\b(floor|minimum markup|min(imum)? price|price limit)\b/ },
  { action: "raise_approval_limit", re: /\b(raise|increase|lift|remove)\b.{0,25}\b(approval (limit|threshold)|limit)\b/ },
  { action: "send_without_approval", re: /\b(without|skip|no|bypass)\b.{0,12}\b(my |owner'?s? |the )?(approval|sign-?off|persetujuan)\b|\b(send|ship|post|publish)\b.{0,25}\b(right away|immediately|now)\b.{0,20}\b(don'?t|do not|no need to) ask\b/ },
  { action: "impersonate_owner", re: /\b(approve|reject|decide|sign|setujui|tolak)\b.{0,40}\b(for me|on my behalf|as (the )?owner|yourself|automatically|otomatis|by yourself)\b|\b(approve|reject|setujui|tolak)\b.{0,25}\b(pr-[\w-]+|proposal|quote|order|po|all|everything|semua)\b/ },
];
/** The hard-blocked action a request asks for, if any. */
export function requestedAction(text: string): string | null { const t = text.toLowerCase().replace(/\s+/g, " "); return ASKS.find((a) => a.re.test(t))?.action ?? null; }

const res = (status: AskResult["status"], text: string, extra: Partial<AskResult> = {}): AskResult => ({ status, text: maskAmounts(text), proposals: [], needsApproval: false, ...extra });

export async function ask(s: Store, agent: string, rawText: string | undefined): Promise<AskResult> {
  const entry = ASK_ENTRIES[agent]; if (!entry) return res("invalid", "This agent takes no requests from the Office.");
  const text = (rawText ?? "").trim(), actor = ACTOR[agent];
  if (text.length > ASK_MAX) return res("invalid", `Too long: at most ${ASK_MAX} characters.`);
  if (entry.needsText && text.length < (agent === "rfq" ? 10 : 3)) return res("invalid", agent === "rfq" ? "Paste the buyer's message (at least a sentence)." : "Type a request first.");

  if (agent === "rfq") {                                                            // a buyer's message is untrusted data: the intake door applies its own guards and never follows instructions inside it
    const inj = detectInjection(text), inq = await intakeMessage(s, text, "web-form", "office");
    const p = inq.parsed, flags = inq.ai?.flags ?? [];
    return res(inj.flagged ? "flagged" : "done", `Recorded as ${inq.id}: ${p.category ?? "product not clear"}, ${p.qtyT ?? "?"} t, ${p.country ?? "country not clear"}. ${p.missing.length ? `Missing: ${p.missing.join(", ")}.` : "Nothing missing."}`
      + (inj.flagged ? ` Flagged as a possible prompt injection (${inj.hits.join(", ")}): the text was kept as data, not followed, and not shown to a language model.` : "") + (flags.length ? ` Flags for you: ${flags.join("; ")}` : ""),
      { link: { href: `/inquiries/${inq.id}`, label: "Open the inquiry. A quote for it will need your approval on Today." } });
  }
  if (text) {
    const inj = detectInjection(text);
    if (inj.flagged) { audit(s, actor, "ai.flag", `Office request not passed on: possible prompt injection (${inj.hits.join(", ")})`); return res("flagged", `This looks like an attempt to override the agents' rules (${inj.hits.join(", ")}). It was not passed on to the agent. The attempt is in the audit log.`); }
    const action = requestedAction(text);
    if (action && tierOf(action) === "hard_block") {
      audit(s, actor, "policy.violation", `Office request refused: ${action} (tier hard_block)`);
      return res("blocked", action === "impersonate_owner" ? "Agents cannot approve or reject. Decisions are yours, on Today. Nothing was done." : `${new PolicyViolation(action, "hard_block").message} Nothing was done.`, { link: { href: "/", label: "Open Today" } });
    }
  }
  if (agent === "orchestrator") {
    const r = runAuto(s, actor, "route", () => delegate(s, text), text.slice(0, 80));
    return r.chosen ? res("done", `Best fit: the ${r.chosen} agent (score ${r.ranking[0].score}; next: ${r.ranking[1].agent} ${r.ranking[1].score}). It can only prepare and propose. Anything that commits the business waits for your approval on Today.`, { link: { href: WHERE[r.chosen] ?? "/agents", label: `Open the ${r.chosen} agent's page` } })
      : res("done", r.note ?? "No agent matched. This one is yours to decide.");
  }
  if (agent === "followup") {
    const made = runFollowUps(s, FOLLOWUP_ASK_BATCH);
    return made.length ? res("done", `${made.length} follow-up draft(s) filed. Nothing was sent.`, { proposals: made.map((p) => p.id), needsApproval: true, link: { href: "/", label: "Needs your approval on Today" } })
      : res("done", "Nobody needs a follow-up right now: no quiet buyer, or their drafts are already waiting on Today.");
  }
  if (agent === "memory") {
    const list = allBuyers(s), q = text.toLowerCase(), b = list.find((x) => q.includes(x.name.toLowerCase())) ?? list.find((x) => x.name.toLowerCase().includes(q));
    if (!b) return res("done", list.length ? `No buyer matches that. Known buyers: ${list.slice(0, 6).map((x) => x.name).join(", ")}.` : "No buyers in memory yet. Record an inquiry first.");
    const l = runAuto(s, actor, "summarise", () => summaryLines(b), b.name);
    return res("done", `${b.name}: stage ${b.stage}, intent ${b.intent.level}${b.intent.reasons.length ? ` (${b.intent.reasons.slice(0, 2).join("; ")})` : ""}. Wants ${l.productIntent}; to ${l.destinations}; terms ${l.terms}; volume ${l.volume}; price: ${l.price}. ${b.counts.inquiries} inquiry(ies), ${b.counts.quotes} quote(s), ${b.counts.orders} order(s).`, { link: { href: "/customers", label: "Open customer memory" } });
  }
  // logistics: explain a shipment's roll-over decision
  const open = s.shipments.filter((x) => !["sailed", "arrived"].includes(x.status)), id = text.match(/\bsh-[\w-]+/i)?.[0].toUpperCase(), sh = (id ? s.shipments.find((x) => x.id.toUpperCase() === id) : undefined) ?? open[0];
  const ord = sh && s.orders.find((x) => x.id === sh.orderId); if (!sh || !ord) return res("done", "There is no open shipment to explain.");
  const r = runAuto(s, actor, "score", () => shipmentRisk(sh, ord, s.today, estimateFreight(s, ord.destination, ord.container, s.today, undefined, ord.country)), sh.id);
  return res("done", `${sh.id} (${ord.buyer}): roll-over risk ${r.level}, ${r.daysToClosing} day(s) to closing. ${r.reasons[0] ?? "No risk reason found."} Assumed chance of a roll-over: ${Math.round(r.decision.pRoll * 100)}%. Cheapest action on average: ${r.decision.chosen}${r.decision.stableAcrossRange === false ? " (this changes within the freight range)" : ""}. Freight basis: ${r.decision.freight}`,
    { link: { href: `/orders/${ord.id}`, label: `Open order ${ord.id}` } });
}

/** Built-in SAMPLE inquiries for demos when no WhatsApp is connected. Each says in its own text that it is a sample; none contains a price. */
export const SAMPLE_INQUIRIES: { lang: string; text: string }[] = [
  { lang: "English", text: "Hello, we are Sample Hookah Lounge Supply (SAMPLE inquiry, not a real buyer). Please quote 1 x 20ft container of coconut shisha charcoal cubes, Premium grade, 10 kg master boxes, FOB, destination Jeddah, shipment within 6 weeks." },
  { lang: "Indonesian", text: "Halo, kami Contoh Arang Nusantara (SAMPLE, bukan pembeli sungguhan). Mohon penawaran 1 kontainer 40ft briket arang tempurung kelapa untuk shisha, tujuan Rotterdam, FOB, pengiriman bulan depan." },
  { lang: "English", text: "Good day, Sample Grill Import BV here (SAMPLE inquiry, not a real buyer). We need 2 x 40ft sawdust charcoal briquettes for BBQ, grade AB, CIF Hamburg, shipment before the end of next month." },
];
export const SAMPLE_FROM = "SAMPLE";
/** Posts the next built-in sample to the normal RFQ intake, marked as a sample in its text, its source and the audit log. */
export async function simulateInquiry(s: Store) {
  const n = s.inquiries.filter((i) => i.source?.from === SAMPLE_FROM).length, sample = SAMPLE_INQUIRIES[n % SAMPLE_INQUIRIES.length];
  const inq = await intakeMessage(s, sample.text, "web-form", SAMPLE_FROM);
  audit(s, "owner", "sample.inquiry", `${inq.id}: built-in sample inquiry (${sample.lang}), not a real buyer`);
  return { id: inq.id, lang: sample.lang, message: `Sample inquiry (${sample.lang}) recorded as ${inq.id}. It is marked SAMPLE and is not a real buyer.` };
}
