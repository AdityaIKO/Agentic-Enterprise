/** Where the money is: every open deal with what it is worth, how likely it is, and the one step that moves it, in order of what that step earns.
 *  Expected profit = tonnes x the owner's margin per tonne x the chance of an order. The chance starts from a table per stage and moves to the owner's
 *  own results as leads are won and lost. The share of that profit a step protects or adds is a judgement, written down in SHARE. No model is used:
 *  the same records always give the same list, and every line says how it was worked out. */
import type { Inquiry, Lead, Product, Store } from "../types";
import type { LeadRecord, Stage } from "../agents/registry";
import { liveRecords, STAGES, STAGE_NAME } from "../agents/registry";
import { receivables } from "../agents/finance";
import { followUpCandidates } from "../agents/followup";
import { dealOf, turn, hoursSince } from "../leads/conversation";
import { urgencyOf } from "../leads/interest";
import { isExamplePrice } from "../leads/fill";
import { MOQ } from "../agents/rfq";
import { seedStore } from "../seed";

/** Chance that a lead at this stage becomes an order, before the owner's own results count. Assumptions, from typical cold B2B trade. */
export const PRIOR: Partial<Record<Stage, number>> = { new: 0.02, engaged: 0.05, specs_known: 0.1, quoted: 0.15, negotiating: 0.25, sample: 0.35 };
const INTEREST: Record<string, number> = { none: 0.4, low: 0.7, medium: 1, high: 1.4, "very high": 1.8 }, WEIGHT = 12;   // WEIGHT: how many finished leads it takes for his own results to count as much as the table
const idx = (x: string) => (STAGES as readonly string[]).indexOf(x);

/** Of the finished leads that reached this stage, how many ordered. Buyers who wrote to him and companies he wrote to are counted apart: a few orders
 *  from people who came by themselves say nothing about cold letters. The rarer an order is at a stage, the more results it takes to move its chance. */
export function winRate(s: Store, stage: Stage, origin: LeadRecord["origin"] = "inbound"): { p: number; n: number; won: number } {
  let n = 0, won = 0;
  for (const r of liveRecords(s)) {
    if (r.origin !== origin || sample(s, r)) continue; const reached = Math.max(idx(r.lastMain), ...r.history.map((h) => idx(h.to))), ordered = reached >= idx("order"), over = ordered || r.stage === "lost" || r.stage === "do_not_contact" || r.stage === "quiet";
    if (over && reached >= idx(stage)) { n++; if (ordered) won++; }
  }
  const prior = PRIOR[stage] ?? 0.02, weight = Math.max(WEIGHT, 1 / prior); return { p: (prior * weight + won) / (weight + n), n, won };
}

let shipped: { orders: Set<string>; leads: Set<string> } | null = null;
const demo = () => { if (!shipped) { const d = seedStore(); shipped = { orders: new Set(d.orders.map((o) => `${o.id}|${o.buyer}`)), leads: new Set(d.leads.map((l) => l.id)) }; } return shipped; };
/** The records the app ships with to show how it works. They never lead to an automatic step. */
export const sampleOrder = (o?: { id: string; buyer: string }) => !!o && demo().orders.has(`${o.id}|${o.buyer}`);
export const sampleLead = (l?: Lead) => !!l && l.source === "sample" && demo().leads.has(l.id);
/** From the "Simulate an inquiry" button of the Office. */
export const sampleInquiry = (i?: Inquiry) => i?.source?.from === "SAMPLE";
function sample(s: Store, r: LeadRecord) { const iq = s.inquiries.filter((i) => i.leadId === r.id); if (iq.length && iq.every(sampleInquiry)) return true; const l = r.prospectId ? s.leads.find((x) => x.id === r.prospectId) : undefined; if (sampleLead(l)) return true; const o = s.orders.filter((x) => x.leadId === r.id); return o.length > 0 && o.every(sampleOrder); }

export interface Deal { rec: LeadRecord; name: string; country?: string; product?: Product; tonnes: number; assumed: string[]; marginPerT: number; profit: number; p: number; expected: number; why: string; inquiry?: Inquiry }
const FIRST_ORDER_MAX = 4;   // containers: a stranger who says "500 tonnes a month" is counted as a first order of at most this
/** Every open lead with what it is worth. */
export function deals(s: Store): Deal[] {
  const out: Deal[] = [];
  for (const r of liveRecords(s)) {
    if (!(r.stage in PRIOR) || sample(s, r)) continue;
    const b = r.buyerId ? s.buyers?.[r.buyerId] : undefined, l = r.prospectId ? s.leads.find((x) => x.id === r.prospectId) : undefined; if (b?.doNotContact || l?.status === "skip") continue;
    const inqs = s.inquiries.filter((i) => i.leadId === r.id && i.status !== "lost").sort((a, c) => c.createdAt.localeCompare(a.createdAt)), of = <K extends keyof Inquiry["parsed"]>(k: K) => inqs.find((i) => i.parsed[k])?.parsed[k];
    const cat = of("category") ?? l?.prospect?.arm.category, inCat = s.products.filter((p) => p.category === cat), named = s.products.find((p) => p.id === of("productId")), assumed: string[] = [];
    const product = named ?? [...inCat].sort((a, c) => a.listPriceUsdT - a.supplierPriceUsdT - (c.listPriceUsdT - c.supplierPriceUsdT))[Math.floor((inCat.length - 1) / 2)];   // the middle margin of the category
    if (product && !named && inCat.length > 1) assumed.push("grade"); if (!product) assumed.push("product");
    const margins = s.products.map((p) => p.listPriceUsdT - p.supplierPriceUsdT).sort((a, c) => a - c), list = product ? product.listPriceUsdT - product.supplierPriceUsdT : margins[Math.floor(margins.length / 2)] ?? 0;
    const agreed = s.proposals.filter((p) => p.action.type === "send_quote" && p.status === "approved" && inqs.some((i) => i.id === (p.action.data as { inquiryId?: string }).inquiryId)).at(-1), quoted = Number((agreed?.action.data as { priceUsdT?: number })?.priceUsdT) || 0;
    const marginPerT = quoted && product ? quoted - product.supplierPriceUsdT : list, box = of("container") ?? "40ft", asked = of("qtyT") as number | undefined;
    const cap = FIRST_ORDER_MAX * MOQ["40ft"].max, tonnes = asked ? Math.min(asked, cap) : MOQ[box].max; if (!asked) assumed.push("one container"); else if (asked > cap) assumed.push(`first order of ${cap} t, he says ${asked} t`);
    const w = winRate(s, r.stage, r.origin), boost = b?.interest ? INTEREST[b.interest.level] : l ? (l.tier === "A" ? 1.3 : l.tier === "B" ? 0.8 : 0.4) : 1, ready = b && dealOf(b).stage === "ready", p = Math.min(0.9, ready ? Math.max(0.6, w.p) : w.p * boost), profit = Math.max(0, marginPerT) * tonnes;
    out.push({ rec: r, name: !b && l ? l.companyName : r.name, country: r.country, product, tonnes, assumed, marginPerT, profit, p, expected: profit * p, inquiry: inqs[0],
      why: `${tonnes} t x USD ${Math.round(marginPerT)}/t x ${Math.round(p * 100)}% chance (${ready ? "ready to order" : STAGE_NAME[r.stage]}${b?.interest ? `, ${b.interest.level} interest` : l ? `, tier ${l.tier}` : ""}${w.n ? `, ${w.won} of your ${w.n} finished leads at this stage ordered` : ""})${assumed.length ? `; assumed: ${assumed.join(", ")}` : ""}` });
  }
  return out.sort((a, b) => b.expected - a.expected);
}

/** The part of a deal's expected profit that doing this step now protects or adds (for a payment: the part of the invoice at risk). Judgements, in one place. */
export const SHARE = { answer: 0.5, order: 0.5, quote: 0.4, clarify: 0.3, followup: 0.2, first: 0.5, deposit: 0.3, po: 0.3, supplier: 0.15, overdue: 0.1, due: 0.02 } as const;
export interface Move { kind: keyof typeof SHARE; usd: number; what: string; why: string; href: string; ref: string; ready?: string }   // ready: the proposal that already does it
/** The next steps, by what each one earns. One line per deal: its most valuable step. */
export function moves(s: Store, now = Date.now()): Move[] {
  const out: Move[] = [], pend = s.proposals.filter((p) => p.status === "pending"), has = (type: string, k: string, v?: string) => (v ? pend.find((p) => p.action.type === type && (p.action.data as Record<string, unknown>)[k] === v)?.id : undefined);
  const quiet = new Map(followUpCandidates({ ...s, proposals: [] }).map((c) => [c.buyer.id, c]));       // also those with a draft already waiting
  for (const d of deals(s)) {
    const b = d.rec.buyerId ? s.buyers?.[d.rec.buyerId] : undefined, l = d.rec.prospectId ? s.leads.find((x) => x.id === d.rec.prospectId) : undefined, i = d.inquiry, stage = b ? dealOf(b).stage : undefined, at = i ? `/inquiries/${i.id}` : l && !b ? `/leads/${l.id}` : "/registry";
    const add = (kind: Move["kind"], what: string, href = at, ready?: string) => out.push({ kind, usd: d.expected * SHARE[kind], what, why: d.why, href, ref: d.rec.id, ready }), last = b?.thread?.at(-1);
    if (b && stage === "ready" && !s.orders.some((o) => o.leadId === d.rec.id)) add("order", `${d.name} is ready to order: confirm price and terms, then create the order`, at, has("create_order", "inquiryId", i?.id));
    else if (b && last && turn(b) === "you") { const u = urgencyOf(b, b.interest?.level ?? "none", now), h = hoursSince(last.t, now); if (u.urgency !== "none") add("answer", `Answer ${d.name}: waiting ${h < 48 ? `${h} h` : `${Math.round(h / 24)} days`}`, at, has("send_quote", "inquiryId", i?.id)); }
    else if (i?.status === "new" && i.clarify?.needed && !last) add("clarify", `Ask ${d.name} for ${i.clarify.missing.join(", ")}`);
    else if (i?.status === "new" && !last && d.product) add("quote", `Quote ${d.name}: ${d.product.name}${i.parsed.qtyT ? `, ${i.parsed.qtyT} t` : ""}`, at, has("send_quote", "inquiryId", i.id));
    else if (b && quiet.has(b.id)) add("followup", `Follow up with ${d.name}: ${quiet.get(b.id)!.why}`, "/followups", has("follow_up", "buyerId", b.id));
    else if (l && !b && ["new", "verified"].includes(l.status) && l.tier !== "C") add("first", `Write to ${d.name} (${l.country}, tier ${l.tier})`, `/leads/${l.id}`, has("send_outreach", "leadId", l.id));
    else if (l && !b && l.status === "contacted" && l.nextAction && l.nextAction <= s.today) add("followup", `Second or third message to ${d.name}`, `/leads/${l.id}`, has("send_outreach", "leadId", l.id));
  }
  for (const o of s.orders) {
    if (sampleOrder(o) || ["shipped", "closed"].includes(o.status)) continue; const prod = s.products.find((p) => p.id === o.productId); if (!prod) continue;
    const profit = Math.max(0, o.priceUsdT - prod.supplierPriceUsdT) * o.qtyT, dp = s.invoices.find((v) => v.orderId === o.id && v.kind === "DP"), why = `${o.qtyT} t x USD ${Math.round(o.priceUsdT - prod.supplierPriceUsdT)}/t margin; latest shipment ${o.deadline}`;
    if (o.poStatus === "none" && dp && !dp.paid) out.push({ kind: "deposit", usd: profit * SHARE.deposit, what: `Get the down payment of ${o.id} (${o.buyer}): production waits for it`, why, href: "/finance", ref: o.id, ready: has("send_reminder", "invoiceId", dp.id) });
    else if (o.poStatus === "none") out.push({ kind: "po", usd: profit * SHARE.po, what: `Order ${o.id} (${o.buyer}) from the supplier`, why, href: `/orders/${o.id}`, ref: o.id, ready: has("send_po", "orderId", o.id) });
    else if (o.poStatus === "sent") out.push({ kind: "supplier", usd: profit * SHARE.supplier, what: `Get the supplier to confirm ${o.id}`, why, href: `/orders/${o.id}`, ref: o.id });
  }
  for (const r of receivables(s)) {
    if (sampleOrder(r.order) || r.status === "later" || out.some((m) => m.kind === "deposit" && m.ref === r.order?.id)) continue; const k = r.status === "overdue" ? "overdue" : "due";
    out.push({ kind: k, usd: r.invoice.amountUsd * SHARE[k], what: k === "overdue" ? `Collect ${r.invoice.id} from ${r.order?.buyer ?? "the buyer"}: ${-r.daysToDue} day(s) late` : `Remind ${r.order?.buyer ?? "the buyer"}: ${r.invoice.id} is due in ${r.daysToDue} day(s)`, why: `USD ${Math.round(r.invoice.amountUsd).toLocaleString("en-US")} outstanding`, href: "/finance", ref: r.invoice.id, ready: has("send_reminder", "invoiceId", r.invoice.id) });
  }
  return out.sort((a, b) => b.usd - a.usd);
}

export interface Pipeline { deals: number; expected: number; best: Deal[]; example: boolean }
export function pipeline(s: Store): Pipeline { const d = deals(s); return { deals: d.length, expected: d.reduce((a, x) => a + x.expected, 0), best: d.slice(0, 5), example: s.products.length > 0 && s.products.every(isExamplePrice) }; }
export const usd = (n: number) => `USD ${Math.round(n).toLocaleString("en-US")}`;
/** The list as text, for Bot Operasi and the briefing. */
export function moneyText(s: Store, n = 7, now = Date.now()): string {
  const p = pipeline(s), m = moves(s, now); if (!p.deals && !m.length) return "No open deals yet. /find looks for buyers now; new inquiries show up here by themselves.";
  return [`Open deals: ${p.deals}, expected profit ${usd(p.expected)}${p.example ? " (with the example prices: set yours on Products)" : ""}`, "", "What earns the most now:", ...m.slice(0, n).map((x, i) => `${i + 1}. ${x.what}${x.ready ? ` (${x.ready} is ready: /approvals)` : ""}\n   ${x.why}`), m.length > n ? `and ${m.length - n} more on Today` : ""].filter((x, i, a) => x || a[i - 1]).join("\n");
}
