/** How likely a buyer is to buy, in five levels, and how urgent the next follow-up is. Rules over the whole conversation, each with its reason.
 *  Interest (what the buyer has told us so far, from their own messages; a product implied only by an ad opener counts as "product", nothing more):
 *   none       wrote once and nothing of their own (a pre-filled opener or "send info"), or said no / found another supplier
 *   low        more than that, but no product in their own words with a volume, port, details or a price question; or says "later"
 *   medium     product (their words) plus a volume, port, details (grade, shape, size, packaging) or a price question;
 *              or the ad's product plus a volume or details; or a volume and a port
 *   high       product with volume and port, or with volume and details; or asks for a sample, payment terms or lead time
 *   very high  high, plus technical requirements (ash, carbon, moisture, size, packaging, lab report) and no open price objection,
 *              or asks for a proforma / confirms the order
 *   A price objection that is still open ("too high") holds the level at high at most.
 *  Urgency (who owes the next message, and how long it has waited):
 *   now / today / soon / later / none, with the date it becomes due. */
import type { BuyerProfile, Inquiry, Store } from "../types";
import { turn, dealOf, hoursSince } from "./conversation";

export type Interest = "none" | "low" | "medium" | "high" | "very high";
export const INTEREST_ORDER: Interest[] = ["none", "low", "medium", "high", "very high"];
export type Urgency = "now" | "today" | "soon" | "later" | "none";

const DETAIL = /\b\d{2}\s*(?:x\s*\d{2}\s*(?:x\s*\d{2})?)?\s*(?:mm|milim\p{L}*|ملم|مم)(?=$|[^\p{L}])|cube|küp|kup\b|hexa|altıgen|altigen|مكعب|سداسي|inner box|master box|iç kutu|ana koli|kutu|carton|كرتون|علبة|\bbags?\b|torba|grade|sınıf|kalite|platinum|premium|premiyum|medium|halaban|tamarind|demirhindi|\bab\b|\bbc\b|\bcd\b|بلاتين|بريميوم|جامبو|jumbo/iu;
const TECH = /\bash\b|kül|رماد|fixed carbon|sabit karbon|كربون|moisture|\bnem\b|رطوبة|kcal|kalori|burn(?:ing)? time|yanma süresi|مدة الاحتراق|lab(?:oratory)? (?:test|report)|analiz raporu|certificate of analysis|\bcoa\b|\bmsds\b|\d{2}\s*(?:mm|milim)|kararma|darken|white ash|beyaz kül|smoke|duman|دخان|\d+\s*[x×]\s*\d+\s*[x×]\s*\d+/iu;

/** The buyer's inquiries, newest last. */
export function inquiriesOf(s: Store, b: BuyerProfile): Inquiry[] {
  const ids = new Set(b.timeline.filter((x) => x.type === "inquiry" && x.ref).map((x) => x.ref!));
  return s.inquiries.filter((i) => ids.has(i.id)).sort((a, c) => a.createdAt.localeCompare(c.createdAt));
}

export function interestOf(s: Store, b: BuyerProfile): { level: Interest; reasons: string[] } {
  const msgs = (b.thread ?? []).filter((m) => m.from === "buyer"), text = msgs.map((m) => m.en ? `${m.text}\n${m.en}` : m.text).join("\n");
  const inqs = inquiriesOf(s, b), sig = new Set((b.signals ?? []).map((g) => g.id)), why: string[] = [];
  const stated = inqs.some((i) => i.parsed.category && !i.opener?.productFromOpener), fromAd = !stated && inqs.some((i) => i.parsed.category);
  const product = stated || fromAd;
  const volume = inqs.some((i) => i.parsed.qtyT !== null && !i.parsed.warnings.some((w) => w.startsWith("Quantity not stated")) || i.parsed.container !== null);
  const port = inqs.some((i) => i.parsed.country || i.parsed.destination || i.parsed.incoterm);
  const detail = DETAIL.test(text), tech = TECH.test(text), asksPrice = sig.has("price") || sig.has("too_expensive");
  const at = (id: string) => (b.signals ?? []).find((g) => g.id === id)?.t ?? "";
  const objection = [at("too_expensive"), at("lowball")].sort().at(-1) ?? "";
  const priceOpen = (sig.has("too_expensive") || sig.has("lowball")) && !["sample", "payment", "confirm", "proforma"].some((id) => at(id) > objection);
  if (sig.has("stop") || dealOf(b).stage === "lost") return { level: "none", reasons: [sig.has("stop") ? "asked not to be contacted" : "said no or found another supplier"] };
  if (stated) why.push("names a product"); else if (fromAd) why.push("product from the ad they tapped");
  if (volume) why.push("gives a volume or container");
  if (port) why.push("gives a port, country or terms");
  if (detail) why.push("gives details (grade, shape, size or packaging)");
  if (tech) why.push("gives technical requirements");
  if (asksPrice && !priceOpen) why.push("asks for prices");
  for (const id of ["sample", "payment", "timing", "proforma", "confirm"]) if (sig.has(id)) why.push({ sample: "asks for a sample", payment: "talks payment terms", timing: "asks lead time or shipping", proforma: "asks for a proforma or bank details", confirm: "confirms the order" }[id]!);
  if (sig.has("lowball")) why.push("claims a lower price elsewhere, no proof yet");
  if (sig.has("quality")) why.push("asks about quality (ash, burn, grades)");
  if (sig.has("trust")) why.push("checks who you are");
  if (priceOpen) why.push("price objection not resolved");
  const paused = dealOf(b).stage === "paused"; if (paused) why.push("said not now / later");

  let level: Interest;
  if (sig.has("proforma") || sig.has("confirm")) level = "very high";
  else if (product && (volume && port || volume && detail || sig.has("sample") || sig.has("payment") || sig.has("timing"))) level = tech && !priceOpen ? "very high" : "high";
  else if (stated && (volume || port || detail || asksPrice) || fromAd && (volume || detail) || volume && port) level = "medium";
  else if (msgs.length <= 1 && !asksPrice && !volume && !port && !detail) level = "none";     // one pre-filled or general message, nothing of their own
  else level = "low";
  if (paused && INTEREST_ORDER.indexOf(level) > 1) level = "low";
  if (level === "none" && msgs.length <= 1) why.unshift("wrote once, nothing of their own yet");
  if (!why.length) why.push("wrote more than once, nothing specific yet");
  return { level, reasons: why };
}

const WAIT_DAYS: Record<Interest, number> = { "very high": 1, high: 2, medium: 3, low: 7, none: 7 };
/** How urgent the next message to this buyer is. */
export function urgencyOf(b: BuyerProfile, level: Interest, now = Date.now()): { urgency: Urgency; why: string; due?: string } {
  const d = dealOf(b), tn = turn(b), last = b.thread?.at(-1);
  if (b.doNotContact) return { urgency: "none", why: "asked not to be contacted" };
  if (d.stage === "lost") return { urgency: "none", why: "closed as lost" };
  if (d.stage === "paused" && d.until && Date.parse(d.until) > now) return { urgency: "later", why: `buyer said later; check again ${d.until}`, due: d.until };
  if (!last) return { urgency: "none", why: "no conversation logged" };
  const h = hoursSince(last.t, now);
  if (tn === "you") {
    if (level === "very high" || level === "high") return { urgency: "now", why: `buyer waiting ${h} h; ${level} interest` };
    if (level === "medium") return h >= 4 ? { urgency: "now", why: `buyer waiting ${h} h` } : { urgency: "today", why: "buyer wrote; answer today" };
    return { urgency: "today", why: h >= 24 ? `buyer waiting ${Math.round(h / 24)} day(s)` : "buyer wrote; answer today" };
  }
  let ownInRow = 0; for (const m of [...(b.thread ?? [])].reverse()) { if (m.from !== "owner") break; ownInRow++; }
  const sg = (id: string) => (b.signals ?? []).find((g) => g.id === id)?.t ?? "";
  if (sg("lowball") && !["sample", "payment", "confirm", "proforma"].some((id) => sg(id) > sg("lowball")))
    return { urgency: "none", why: "he claims a lower price elsewhere: wait for a realistic target and proof (origin, ash, size, photo); do not chase or cut the price unasked" };
  if (ownInRow >= 3) return { urgency: "none", why: `${ownInRow} messages from you without an answer; wait for the buyer` };
  if (level === "none" && ownInRow >= 2) return { urgency: "none", why: "one follow-up already sent to a cold lead; wait for the buyer" };
  const saidWillReply = (b.signals ?? []).some((g) => g.id === "will_reply" && (b.thread ?? []).filter((m) => m.from === "buyer").slice(-1).some((m) => m.t === g.t));
  const wait = Math.max(WAIT_DAYS[level], saidWillReply ? 2 : 0) * 24, due = new Date(Date.parse(last.t) + wait * 3600000).toISOString().slice(0, 10);
  if (h >= wait) return { urgency: level === "very high" || level === "high" ? "now" : "today", why: `no answer for ${Math.round(h / 24)} day(s) after your message; follow up (${level} interest)${ownInRow === 1 ? ", casually first (e.g. ask whether he already has a supplier in Indonesia)" : ""}`, due };
  return { urgency: h >= wait - 24 ? "soon" : "later", why: `${saidWillReply ? "buyer said he will get back to you" : "waiting for the buyer"}; follow up on ${due} if no answer${ownInRow === 1 && !saidWillReply ? " (start casual, e.g. ask whether he already has a supplier in Indonesia)" : ""}`, due };
}

export const URGENCY_RANK: Record<Urgency, number> = { now: 0, today: 1, soon: 2, later: 3, none: 4 };
