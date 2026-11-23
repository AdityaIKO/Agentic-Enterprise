/** Buyer messages (from the Leads bot or the Inquiries page): who wrote, and what the message is.
 *  The number decides who the buyer is: same number, same buyer (B-001 style code), however they sign. The number is sealed (contacts.ts); only its mask is shown.
 *  A buyer known before only by name (same name, no number yet) keeps their profile and gets the number; the reply says so, so a wrong match can be spotted.
 *  Later messages can name the buyer by code instead (/in B-005 ...). Each message gets an id from the buyer and the text, so the same message sent twice is logged once.
 *  What happens with the text:
 *   - a new buyer, or a message that asks for product, quantity or a container: a full inquiry (RFQ agent; the owner drafts the quote);
 *   - a known buyer whose message has none of that ("thanks, we will check"): a reply.
 *  Either way the message joins the buyer's conversation (leads/conversation.ts), which updates signals, deal stage, intent and whose turn it is. */
import crypto from "node:crypto";
import type { BuyerProfile, Inquiry, Store } from "../types";
import { normalisePhone, sealPhone, phoneBuyerId } from "../contacts";
import { parseRfq } from "./rfq";
import { intakeMessage } from "./intake";
import { buyers, rebuildBuyers } from "./customer";
import { addBuyerMessage, countryOf } from "../leads/conversation";
import { audit } from "../store";
import { readBuyerMessage, type MessageRead } from "../leads/read";
import { readOpener } from "../leads/openers";
import { syncLeads } from "./registry";

type Read = ReturnType<typeof addBuyerMessage>;
export type LeadResult =
  | { kind: "inquiry"; inquiry: Inquiry; buyer: BuyerProfile; isNew: boolean; masked: string; matchedByName?: string; read: Read; text: string; model?: MessageRead }
  | { kind: "reply"; buyer: BuyerProfile; masked: string; messageId: string; read: Read; text: string; model?: MessageRead }
  | { kind: "duplicate"; buyer?: BuyerProfile; masked: string }
  | { kind: "error"; error: string };

const norm = (t: string) => t.toLowerCase().replace(/\s+/g, " ").trim();
export const messageIdFor = (key: string, text: string) => `ph-${crypto.createHash("sha256").update(`${key}\n${norm(text)}`).digest("hex").slice(0, 16)}`;
/** Does the text ask for something (product, quantity, container, grade)? */
export const asksForGoods = (text: string) => { const p = parseRfq(text); return p.qtyT !== null || p.category !== null || p.productId !== null || p.container !== null; };
export const findByCode = (s: Store, code: string) => Object.values(buyers(s)).find((b) => b.code?.toLowerCase() === code.trim().toLowerCase());
const isDup = (s: Store, b: BuyerProfile | undefined, id: string) => s.inquiries.some((i) => i.source?.messageId === id) || !!b?.timeline.some((x) => x.ref === id);
const check = (text: string) => { const body = (text ?? "").trim(); return body.length < 2 ? "Send the buyer's message too." : body.length > 4000 ? "That message is too long (4,000 characters at most). Send the part that matters." : null; };

const modelOf = (m: MessageRead) => (m.usedModel ? { lang: m.lang, english: m.english, signalIds: m.signalIds } : undefined);
function asReply(s: Store, existing: BuyerProfile | undefined, body: string, messageId: string, masked: string, o: { channel: string; force?: "inquiry" | "reply"; model: MessageRead; at?: string }) {
  if (o.force === "inquiry" && existing) {                               // the owner says this "reply" is really an inquiry
    existing.timeline = existing.timeline.filter((x) => !(x.type === "reply" && x.ref === messageId));
    if (existing.thread) existing.thread = existing.thread.filter((m) => m.ref !== messageId);
  }
  const reply = o.force ? o.force === "reply" && !!existing : !!existing && !asksForGoods(body) && o.model.kind !== "inquiry";   // the rules see no goods and the reader model (if any) does not call it an inquiry
  if (!reply || !existing) return null;
  const t = o.at ?? new Date().toISOString();
  existing.timeline.push({ t, type: "reply", ref: messageId, note: `buyer wrote: ${body.replace(/\s+/g, " ").slice(0, 160)}${body.length > 160 ? "..." : ""}` });
  if (existing.timeline.length > 100) existing.timeline.shift();
  existing.lastSeen = t;
  const read = addBuyerMessage(s, existing, body, { ref: messageId, channel: o.channel, t, model: modelOf(o.model) });
  audit(s, "Customer memory", "buyer.reply", `${existing.code ?? existing.id} (${masked}) wrote${o.model.lang ? ` in ${o.model.lang}` : ""}; ${read.signals.length ? read.signals.join("; ") : "no signal"}`);
  return { kind: "reply" as const, buyer: existing, masked, messageId, read, text: body, model: o.model };
}

export async function logLeadMessage(s: Store, phoneRaw: string, text: string, opts: { channel?: "whatsapp" | "email" | "web-form" | "unknown"; force?: "inquiry" | "reply"; at?: string } = {}): Promise<LeadResult> {
  const ph = normalisePhone(phoneRaw); if (!ph.ok) return { kind: "error", error: ph.error };
  const bad = check(text); if (bad) return { kind: "error", error: bad }; const body = text.trim();
  if (!s.buyers || !Object.keys(s.buyers).length) rebuildBuyers(s);       // first buyer message: build profiles from order history first, so known buyers are found
  const sealed = sealPhone(ph.digits), id = phoneBuyerId(sealed.hash), messageId = messageIdFor(sealed.hash, body);
  let existing = buyers(s)[id], matchedByName: string | undefined;
  if (!existing) {                                                       // a buyer we knew before by name only (no number yet): give that profile this number
    const name = parseRfq(body).buyerName?.toLowerCase().trim();
    const old = name ? Object.values(buyers(s)).find((x) => !x.phone && x.name.toLowerCase().trim() === name) : undefined;
    if (old) { delete s.buyers![old.id]; for (const p of s.proposals) { const d = p.action.data as { buyerId?: string }; if (d?.buyerId === old.id) d.buyerId = id; } old.id = id; s.buyers![id] = old; existing = old; matchedByName = old.code; }
  }
  if (isDup(s, existing, messageId) && opts.force !== "inquiry") return { kind: "duplicate", buyer: existing, masked: sealed.masked };
  const channel = opts.channel ?? "whatsapp";
  if (existing) { existing.phone ??= sealed; existing.country ??= countryOf(ph.digits); }
  const model = await readBuyerMessage(body, { opener: readOpener(body, s.settings.openers).opener?.label });
  const r = asReply(s, existing, body, messageId, sealed.masked, { channel, force: opts.force, model, at: opts.at }); if (r) { syncLeads(s); return r; }
  const inquiry = await intakeMessage(s, body, channel, sealed.masked, messageId, { hash: sealed.hash, enc: sealed.enc }, model, opts.at);
  const buyer = buyers(s)[id]; buyer.country ??= countryOf(ph.digits);
  const read = addBuyerMessage(s, buyer, body, { ref: messageId, channel, t: inquiry.createdAt, model: modelOf(model) });
  if (matchedByName) audit(s, "Customer memory", "buyer.number_added", `${matchedByName}: matched by name, WhatsApp ${sealed.masked} added`);
  syncLeads(s);
  return { kind: "inquiry", inquiry, buyer, isNew: !existing, masked: sealed.masked, matchedByName, read, text: body, model };
}

/** A later message from a buyer named by code (B-005). Same routing; an inquiry keeps the buyer's sealed number so it lands on the same profile. */
export async function logKnownBuyerMessage(s: Store, code: string, text: string, opts: { channel?: "whatsapp" | "email" | "web-form" | "unknown"; force?: "inquiry" | "reply"; at?: string } = {}): Promise<LeadResult> {
  const b = findByCode(s, code); if (!b) return { kind: "error", error: `No buyer ${code}. The first message from a buyer needs their number: /lead +961 ...` };
  const bad = check(text); if (bad) return { kind: "error", error: bad }; const body = text.trim();
  const masked = b.phone?.masked ?? b.contact ?? "no number", messageId = messageIdFor(b.phone?.hash ?? b.id, body), channel = opts.channel ?? "whatsapp";
  if (isDup(s, b, messageId) && opts.force !== "inquiry") return { kind: "duplicate", buyer: b, masked };
  const force = opts.force ?? (b.phone ? undefined : "reply");            // without a number an inquiry could not be tied back to this profile, so it is logged as a reply
  const model = await readBuyerMessage(body, { opener: readOpener(body, s.settings.openers).opener?.label });
  const r = asReply(s, b, body, messageId, masked, { channel, force, model, at: opts.at }); if (r) { syncLeads(s); return r; }
  const inquiry = await intakeMessage(s, body, channel, masked, messageId, { hash: b.phone!.hash, enc: b.phone!.enc }, model, opts.at);
  const buyer = buyers(s)[b.id] ?? b;
  const read = addBuyerMessage(s, buyer, body, { ref: messageId, channel, t: inquiry.createdAt, model: modelOf(model) });
  syncLeads(s);
  return { kind: "inquiry", inquiry, buyer, isNew: false, masked, read, text: body, model };
}
