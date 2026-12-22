/** The autopilot prepares the next step of every deal as soon as the records allow it, so that the owner only decides:
 *   quote      a complete inquiry with a known grade and the owner's real price, not answered yet
 *   order      the buyer is ready to order and an approved quote gives the price
 *   PO         the order's down payment is in, no purchase order yet
 *   reminder   an invoice is overdue or due within 3 days, at most one per invoice a week
 *   outreach   the second or third message to a company is due
 *  Everything is filed as a proposal for the owner; nothing is sent, ordered or paid from here. A step he rejected is not filed again.
 *  Demo records are never used. The rules pick the step (plan); the model only words the message, outside the data transaction. */
import type { BuyerProfile, Inquiry, Order, Store } from "../types";
import { audit, load, transact } from "../store";
import { aiConfig } from "../ai/gateway";
import { inquiriesOf } from "../leads/interest";
import { dealOf, hoursSince } from "../leads/conversation";
import { isExamplePrice } from "../leads/fill";
import { followUpCandidates } from "../agents/followup";
import { receivables, reminderDraft, type Receivable } from "../agents/finance";
import { buyerKey, buyerOf } from "../agents/customer";
import { priceFor, proposeOrder, proposePo, proposeQuote, proposeReminder, quoteText, type Priced } from "./steps";
import { tellBuyer, type MsgOpts, type Told } from "./messages";
import { sampleInquiry, sampleOrder } from "./money";
import { sales } from "./prospect";
import { draftFor, outreachDue } from "./run";
import type { AutopilotSettings } from "./types";

export const AUTO: AutopilotSettings = { quotes: true, orders: true, reminders: true, outreach: true };
export const autopilotOf = (s: Pick<Store, "sales">): AutopilotSettings => ({ ...AUTO, ...(s.sales?.autopilot ?? {}) });
const WAIT_H = 2, FRESH_DAYS = 14, REMIND_GAP = 7, PER_PASS = 5, BACKLOG = 30, LOOK_BACK = 2 * 86400000, FROM = 6, TO = 22;           // an own conversation gets two hours first; no new cards when 30 already wait; not at night

export type Step = { key: string; kind: "quote"; inq: Inquiry; x: Priced; b?: BuyerProfile } | { key: string; kind: "order"; inq: Inquiry; productId: string; price: number; quoteId: string; b: BuyerProfile } | { key: string; kind: "po"; order: Order } | { key: string; kind: "reminder"; r: Receivable } | { key: string; kind: "outreach"; leadId: string; step: 2 | 3 };
const filed = (s: Store, type: string, k: string, v: string) => s.proposals.filter((p) => p.action.type === type && (p.action.data as Record<string, unknown>)[k] === v);

/** What can be prepared right now. Pure: reads the store, changes nothing. */
export function plan(s: Store, now = Date.now()): Step[] {
  const on = autopilotOf(s), out: Step[] = [], seen = new Set<string>(), from = s.sales?.since ? Date.parse(s.sales.since) - LOOK_BACK : 0;
  for (const inq of [...s.inquiries].sort((a, c) => c.createdAt.localeCompare(a.createdAt))) {               // newest first: an older message of the same buyer does not get a quote of its own
    const b = buyerOf(s, inq), id = b?.id ?? buyerKey(inq).id; if (seen.has(id)) continue; if (inq.status === "new" && !inq.clarify?.needed && inq.parsed.qtyT && inq.parsed.container && inq.parsed.country) seen.add(id); else continue;
    if (!on.quotes || sampleInquiry(inq) || Date.parse(inq.createdAt) < from || now - Date.parse(inq.createdAt) > FRESH_DAYS * 86400000 || b?.doNotContact || inq.ai?.flags.length || inq.ai?.conflicts.some((x) => !x.startsWith("port:")) || filed(s, "send_quote", "inquiryId", inq.id).length) continue;
    const last = b?.thread?.at(-1); if (last && (last.from === "owner" || hoursSince(last.t, now) < WAIT_H) || (b && ["lost", "ready", "won"].includes(dealOf(b).stage))) continue;
    const x = priceFor(s, inq); if (x?.sure && !isExamplePrice(x.product)) out.push({ key: `quote:${inq.id}`, kind: "quote", inq, x, b });
  }
  if (on.orders) {
    for (const b of Object.values(s.buyers ?? {})) {
      if (b.doNotContact || dealOf(b).stage !== "ready") continue; const inqs = inquiriesOf(s, b), done = [...inqs].reverse().find((i) => i.parsed.qtyT && i.parsed.container && i.parsed.country); if (!done) continue;
      const q = s.proposals.filter((p) => p.action.type === "send_quote" && p.status === "approved" && inqs.some((i) => i.id === (p.action.data as { inquiryId?: string }).inquiryId)).sort((a, c) => (c.decidedAt ?? "").localeCompare(a.decidedAt ?? ""))[0], d = q?.action.data as { priceUsdT?: number; productId?: string } | undefined;
      const productId = done.parsed.productId ?? d?.productId; if (!q || !d?.priceUsdT || !productId || (d.productId && d.productId !== productId)) continue;       // another grade than the quoted one: the price is not known
      if (inqs.some((i) => filed(s, "create_order", "inquiryId", i.id).some((p) => (p.decidedAt ?? p.createdAt) >= (q.decidedAt ?? "")))) continue;
      out.push({ key: `order:${done.id}`, kind: "order", inq: done, productId, price: d.priceUsdT, quoteId: q.id, b });
    }
    for (const o of s.orders) {
      if (sampleOrder(o) || o.poStatus !== "none" || !["confirmed", "sourcing"].includes(o.status) || filed(s, "send_po", "orderId", o.id).length) continue;
      const dp = s.invoices.find((v) => v.orderId === o.id && v.kind === "DP"); if (!dp || dp.paid) out.push({ key: `po:${o.id}`, kind: "po", order: o });
    }
  }
  if (on.reminders) for (const r of receivables(s)) {
    if (!r.order || sampleOrder(r.order) || r.daysToDue > 3) continue; const old = filed(s, "send_reminder", "invoiceId", r.invoice.id);
    if (old.length >= 4 || old.some((p) => p.status === "pending" || now - Date.parse(p.createdAt) < REMIND_GAP * 86400000)) continue; out.push({ key: `reminder:${r.invoice.id}`, kind: "reminder", r });
  }
  if (on.outreach) for (const l of outreachDue(s)) out.push({ key: `outreach:${l.id}`, kind: "outreach", leadId: l.id, step: (l.outreach.length + 1) as 2 | 3 });
  return out;
}

const PURPOSE = {
  quote: "It is the offer he asked for: thank him briefly, give the price and what it includes, and ask how he wants to go on.",
  reminder: "It is a payment reminder to a customer we want to keep: friendly, clear about the amount and the date, one question.",
  followup: "It is a short follow-up after silence, two to four sentences. Start from the last open point in the talk instead of a general phrase, and end with one easy question. No pressure, no price and no new offer.",
};
async function file(st: Step, o: MsgOpts): Promise<boolean> {
  const s0 = load();
  if (st.kind === "outreach") { const l = s0.leads.find((x) => x.id === st.leadId); return !!l && draftFor(l, st.step); }
  let t: Told | undefined;
  if (st.kind === "quote") t = await tellBuyer(s0, "Quote agent", { purpose: PURPOSE.quote, base: quoteText(st.inq, st.x), must: [st.x.price, st.inq.parsed.qtyT!], buyer: st.b, country: st.inq.parsed.country ?? undefined, raw: st.inq.raw, ...o });
  if (st.kind === "reminder") { const base = reminderDraft(st.r).replace(/^Subject:.*\n+/, ""), b = st.r.order?.buyerId ? s0.buyers?.[st.r.order.buyerId] : undefined; t = await tellBuyer(s0, "Finance agent", { purpose: PURPOSE.reminder, base, must: [st.r.invoice.amountUsd], buyer: b, country: st.r.order?.country, ...o }); }
  return transact((s) => {
    const x = plan(s).find((y) => y.key === st.key); if (!x) return false;                                    // the facts changed while the text was written: he answered, paid or decided
    if (x.kind === "quote" && t) { if (st.kind !== "quote" || x.x.price !== st.x.price || x.x.product.id !== st.x.product.id) return false; proposeQuote(s, s.inquiries.find((i) => i.id === x.inq.id)!, x.x, t, "Prepared by the autopilot: the inquiry is complete and nobody answered it yet."); }
    else if (x.kind === "order") proposeOrder(s, x.inq, s.products.find((p) => p.id === x.productId)!, x.price, { buyer: x.b.name, why: `${dealOf(x.b).why[0].toUpperCase()}${dealOf(x.b).why.slice(1)}. The price is the one you approved in ${x.quoteId}; change it if you agreed another.` });
    else if (x.kind === "po") proposePo(s, x.order, s.invoices.some((v) => v.orderId === x.order.id && v.kind === "DP" && v.paid) ? "The down payment is in." : "");
    else if (x.kind === "reminder" && t) proposeReminder(s, x.r, t); else return false;
    audit(s, "Orchestrator", "autopilot.prepared", x.key); return true;
  });
}

const g = globalThis as unknown as { __autopilot?: { busy: boolean; last: number; rest: Map<string, number> } }, st8 = () => (g.__autopilot ??= { busy: false, last: 0, rest: new Map() });
/** One pass: prepares up to five steps. A step that fails rests for six hours instead of being tried every few minutes. */
export async function autopilot(o: MsgOpts = {}, now = Date.now()): Promise<string[]> {
  const st = st8(); if (st.busy) return []; st.busy = true; const done: string[] = [];
  try {
    if (!load().sales?.since) transact((x) => { sales(x).since = new Date(now).toISOString(); });      // first run on this data: what is older than two days was answered by hand
    const s = load(); if (s.proposals.filter((p) => p.status === "pending").length >= BACKLOG) return [];
    for (const x of plan(s, now).filter((y) => (st.rest.get(y.key) ?? 0) < now).slice(0, PER_PASS)) {
      try { if (await file(x, o)) done.push(x.key); else st.rest.set(x.key, now + 6 * 3600000); }
      catch (e) { st.rest.set(x.key, now + 6 * 3600000); transact((y) => audit(y, "Orchestrator", "autopilot.failed", `${x.key}: ${String((e as Error).message).slice(0, 160)}`)); }
    }
    return done;
  } finally { st.busy = false; }
}
/** Every ten minutes during the day, called by the scheduler. */
export async function autopilotTick(now = new Date()): Promise<string[]> { const st = st8(), h = now.getHours(); if (h < FROM || h >= TO || now.getTime() - st.last < 600000) return []; st.last = now.getTime(); return autopilot({}, now.getTime()); }
export function setAutopilot(s: Store, v: Partial<AutopilotSettings>) { const cur = autopilotOf(s); for (const k of Object.keys(AUTO) as (keyof AutopilotSettings)[]) if (typeof v[k] === "boolean") cur[k] = v[k]!; sales(s).autopilot = cur; audit(s, "owner", "autopilot.settings", Object.entries(cur).map(([k, x]) => `${k} ${x ? "on" : "off"}`).join(", ")); return cur; }

/** The follow-up texts for the buyers who are due, in their language and from the last open point of the talk. Without a model: none, and the agent's own text is used. */
export async function followUpTexts(limit: number, o: MsgOpts = {}): Promise<Record<string, Told>> {
  const out: Record<string, Told> = {}; if (o.cfg === undefined ? !aiConfig() : !o.cfg) return out; const s = load();
  await Promise.all(followUpCandidates(s).slice(0, limit).map(async (c) => { const t = await tellBuyer(s, "Follow-up agent", { purpose: PURPOSE.followup, base: c.draft, buyer: c.buyer, country: c.buyer.country, ...o }).catch(() => null); if (t?.byModel) out[c.buyer.id] = t; }));
  return out;
}
