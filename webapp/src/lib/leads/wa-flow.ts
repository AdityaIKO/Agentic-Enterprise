/** What happens when Meta's webhook delivers WhatsApp traffic, and when the owner approves a reply to send.
 *   buyer message  -> the same path as a message pasted into the Leads bot (leadin.ts): one buyer per number, the conversation, signals,
 *                     inquiry or reply, lead registry. Then the automatic first reply if this is a new buyer (greet.ts), then the buyer
 *                     card in the Leads bot with a suggested reply, exactly as for a pasted message.
 *   owner echo     -> a message the owner sent from the WhatsApp Business app: logged as "you sent", so whose turn it is stays right.
 *   approved reply -> sendApproved(): sent through the Cloud API inside the 24-hour window, then logged like /sent.
 *  Network calls never run inside a store transaction: decide, send, then record. Meta retries a webhook it thinks failed, so every message
 *  id is handled once. */
import type { BuyerProfile, Store } from "../types";
import { load, transact, transactAsync, audit } from "../store";
import { logLeadMessage, type LeadResult } from "../agents/leadin";
import { addOwnerMessage } from "./conversation";
import { greetingFor, greetSettings, translateGreeting, callLine, type GreetVariant } from "./greet";
import { buyerLang, LANG_NAME } from "./lang";
import { transcribe, describeImage } from "../ai/media";
import type { AiConfig, Transport } from "../ai/gateway";
import { openPhone, phoneHash, phoneBuyerId, normalisePhone } from "../contacts";
import { extractInbound, sendText, windowLeftH, isoOf, notifyOwner, downloadMedia, type SendResult, type InboundText, type CallEvent } from "../whatsapp";
import { recordSent } from "../feedback";
import { buyerOfNumber, hold, joinHeld, mustWait, notBuyer } from "./chats";
import type { YEvent } from "../ycloud";

const KEEP = 500;
const remember = (list: string[], id: string) => { list.push(id); if (list.length > KEEP) list.splice(0, list.length - KEEP); };
const wa = (s: Store) => (s.wa ??= { seen: [], sent: [] });

export interface Deps {
  sort?: boolean; name?: string;                                                  // sort: new Indonesian numbers and chats we started wait for the owner's word; name: what they call themselves on WhatsApp
  send?: (to: string, body: string) => Promise<SendResult>;
  push?: (r: Exclude<LeadResult, { kind: "duplicate" | "error" }>, note?: string) => Promise<unknown> | void;
  alert?: (text: string) => Promise<unknown> | void;                               // a plain message to the owner (a call attempt)
  download?: typeof downloadMedia; transcribe?: typeof transcribe; describe?: typeof describeImage;
  ai?: { cfg?: AiConfig | null; transport?: Transport };                          // for translating the first reply into a new language
}
export interface WebhookOutcome { held: number; buyers: number; greeted: number; echoes: number; calls: number; skipped: number; errors: string[] }

/** Handles one verified webhook payload. */
export async function handleWebhook(payload: unknown, deps: Deps = {}): Promise<WebhookOutcome> {
  const send = deps.send ?? sendText, out: WebhookOutcome = { held: 0, buyers: 0, greeted: 0, echoes: 0, calls: 0, skipped: 0, errors: [] };
  const { texts, echoes, calls, ignored } = extractInbound(payload); out.skipped += ignored;
  for (const m of texts) {
    const fresh = transact((s) => { const w = wa(s); if (w.seen.includes(m.id)) return false; remember(w.seen, m.id); w.lastIn = new Date().toISOString(); return true; });
    if (!fresh) { out.skipped++; continue; }
    const s = load(), known = !!buyerOfNumber(s, m.from); if (notBuyer(s, m.from)) { out.skipped++; continue; }                          // the owner said: a supplier, a friend
    if (!known && deps.sort && mustWait(m.from)) { hold(m.from, [{ id: m.id, t: isoOf(m.timestamp) ?? new Date().toISOString(), from: "buyer", text: m.text }], deps.name); out.held++; continue; }   // most likely a supplier or family: the owner decides
    try { await onBuyerMessage(m, send, deps, out); if (!known) joinHeld(m.from); if (deps.name) transact((x) => { const b = buyerOfNumber(x, m.from); if (b && !b.alias) b.alias = deps.name!.slice(0, 80); }); } catch (e) { out.errors.push((e as Error).message); transact((s) => { wa(s).lastError = `${new Date().toISOString().slice(0, 16)} ${(e as Error).message}`.slice(0, 200); audit(s, "WhatsApp", "wa.error", (e as Error).message.slice(0, 200)); }); }
  }
  for (const e of echoes) {
    const done = transact((s) => {
      const w = wa(s); if (w.sent.includes(e.id) || w.seen.includes(e.id)) return "skip"; remember(w.seen, e.id);
      const ph = normalisePhone(e.to), b = ph.ok ? s.buyers?.[phoneBuyerId(phoneHash(ph.digits))] : undefined; if (!b) return deps.sort && ph.ok && !notBuyer(s, ph.digits) ? "hold" : "unknown";
      addOwnerMessage(s, b, e.text, { channel: "whatsapp (sent from your phone)", t: isoOf(e.timestamp) }); recordSent(s, b.id, e.text); return "logged";
    });
    if (done === "hold") { hold(e.to, [{ id: e.id, t: isoOf(e.timestamp) ?? new Date().toISOString(), from: "owner", text: e.text }]); out.held++; }   // the owner wrote first: kept until they answer
    else if (done === "logged") out.echoes++; else out.skipped++;
  }
  for (const c of calls) {
    const fresh = transact((s) => { const w = wa(s), k = `call:${c.id}`; if (w.seen.includes(k)) return false; remember(w.seen, k); return true; });
    if (!fresh || !/connect|ring|missed|incoming/.test(c.event)) { out.skipped++; continue; }
    out.calls++; await onCall(c, send, deps);
  }
  return out;
}

/** One event of the YCloud connection: a new message, one the owner sent from the phone, or an old one from before the connection. */
export async function takeEvent(e: YEvent, deps: Deps = {}): Promise<WebhookOutcome | null> {
  const s = load(); if (e.own && s.wa?.own !== e.own) transact((x) => { wa(x).own = e.own; });
  if (e.earlier) { const x = e.earlier; if (!notBuyer(s, x.digits)) { const b = buyerOfNumber(s, x.digits); if (!(b && b.thread?.some((m) => m.ref === x.msg.id))) hold(x.digits, [x.msg], x.name); } if (!s.wa?.historyAt || Date.now() - Date.parse(s.wa.historyAt) > 60000) transact((y) => { wa(y).historyAt = new Date().toISOString(); }); return null; }
  return e.payload ? handleWebhook(e.payload, { ...deps, sort: true, name: e.name }) : null;
}

/** Voice notes are transcribed and pictures described, so the buyer's content is read like a typed message. Failures keep the plain note. */
async function enrich(m: InboundText, deps: Deps): Promise<{ text: string; note?: string }> {
  const md = m.media; if (!md || !["voice", "audio", "image"].includes(md.type)) return { text: m.text };
  const got = await (deps.download ?? downloadMedia)(md.id);
  if (!got.ok) return { text: m.text, note: `Could not read the ${md.type === "image" ? "picture" : "voice note"}: ${got.error}.` };
  if (md.type === "image") {
    const d = await (deps.describe ?? describeImage)(got.data, got.mime || md.mime, md.caption);
    if (!d.ok) return { text: m.text, note: `Picture not described: ${d.error}.` };
    return { text: `${md.caption ? `${md.caption}\n` : ""}[photo, described automatically (open it in WhatsApp to check): ${d.description}${d.visibleText ? ` Text in it: "${d.visibleText}"` : ""}]` };
  }
  const t = await (deps.transcribe ?? transcribe)(got.data, got.mime || md.mime);
  if (!t.ok) return { text: m.text, note: `Voice note not transcribed: ${t.error}.` };
  return { text: `${t.text}\n[voice note, transcribed automatically: listen in WhatsApp to check]` };
}

/** A buyer tried to call. KCMAS handles WhatsApp by message, so it answers in the buyer's language that messages work best. */
async function onCall(c: CallEvent, send: NonNullable<Deps["send"]>, deps: Deps) {
  const s = load(), ph = normalisePhone(c.from), b = ph.ok ? s.buyers?.[phoneBuyerId(phoneHash(ph.digits))] : undefined;
  const who = b ? `${b.code}` : `a number not yet in KCMAS (${c.from.slice(0, 2)}…${c.from.slice(-4)})`;
  const lang = b ? buyerLang((b.thread ?? []).filter((x) => x.from === "buyer").map((x) => x.text), undefined, b.country) : "und";
  const r = await replyToCall(c.from, lang === "und" ? "en" : lang, send, deps, b);
  transact((x) => audit(x, "WhatsApp", "wa.call", `${who} tried to call: ${r}`));
  await (deps.alert ?? notifyOwner)(`WhatsApp: ${who} tried to call. ${r}`);
}
async function replyToCall(to: string, lang: string, send: NonNullable<Deps["send"]>, deps: Deps, b?: BuyerProfile): Promise<string> {
  if (b?.doNotContact) return "No message sent: the buyer asked not to be contacted.";
  const line = await callLine(lang, deps.ai ?? {}); if (!line.ok) return `No message sent (${line.why}). Reply from your phone if you want to.`;
  const res = await send(to, line.text);
  if (!res.ok) return `Could not send the "message only" note (${res.error}). Send it from your phone: ${line.text}`;
  transact((x) => { remember(wa(x).sent, res.id); const bb = b ? x.buyers?.[b.id] : undefined; if (bb) addOwnerMessage(x, bb, line.text, { channel: "whatsapp (automatic note after a call)" }); });
  return `Sent the "message only" note in ${LANG_NAME[lang] ?? lang}.`;
}
/** /called B-005 in the Leads bot: the same note, on the owner's word, for a call seen on the phone (calls on a coexistence number do not reach KCMAS). */
export async function noteAfterCall(buyerId: string, deps: Deps = {}): Promise<string> {
  const b = load().buyers?.[buyerId]; if (!b) return "Buyer not found.";
  const to = b.phone?.enc ? openPhone(b.phone.enc) : null; if (!to) return `No WhatsApp number on file for ${b.code}.`;
  const lang = buyerLang((b.thread ?? []).filter((x) => x.from === "buyer").map((x) => x.text), undefined, b.country);
  if (!windowLeftH(lastBuyerAt(b))) { const line = await callLine(lang === "und" ? "en" : lang, deps.ai ?? {}); return `The 24-hour window for ${b.code} is closed, so WhatsApp only takes a paid template. Send this from your phone instead:\n${line.ok ? line.text : "(no wording in their language: write it yourself)"}`; }
  return replyToCall(to, lang === "und" ? "en" : lang, deps.send ?? sendText, deps, b);
}

async function onBuyerMessage(m: InboundText, send: NonNullable<Deps["send"]>, deps: Deps, out: WebhookOutcome) {
  const rich = await enrich(m, deps);
  const r = await transactAsync((s) => logLeadMessage(s, m.from, rich.text, { channel: "whatsapp", at: isoOf(m.timestamp) }));
  if (r.kind === "error") throw new Error(r.error);
  if (r.kind === "duplicate") { out.skipped++; return; }
  out.buyers++;
  if (m.referral) transact((s) => audit(s, "WhatsApp", "wa.from_ad", `${r.buyer.code}: came from ${m.referral!.source ?? "an ad"}${m.referral!.headline ? ` ("${m.referral!.headline.slice(0, 60)}")` : ""}`));
  let note: string | undefined = rich.note;
  if (r.kind === "inquiry" && r.isNew) {
    const plan = greetingFor(load(), load().buyers?.[r.buyer.id] ?? r.buyer, { lang: r.model?.lang, text: rich.text });
    let pick: { send: true; variant: GreetVariant } | { send: false; why: string };
    if (plan.send === "translate") {
      const t = await translateGreeting(greetSettings(load()), plan.lang, deps.ai ?? {});
      if (t.ok) { pick = { send: true, variant: t.variant }; transact((s) => { const g = greetSettings(s); if (!g.variants.some((v) => v.lang === t.variant.lang)) s.settings.waGreet = { ...g, variants: [...g.variants, t.variant] }; audit(s, "WhatsApp", "wa.greeting_translated", `first reply translated into ${t.variant.label}: check it on Settings`); }); }
      else pick = { send: false, why: `${t.why}; nothing was sent rather than a reply in another language` };
    } else pick = plan.send ? { send: true, variant: plan.variant } : plan;
    if (pick.send) {
      const res = await send(m.from, pick.variant.text);
      transact((s) => {
        const b = s.buyers?.[r.buyer.id]; if (!b) return;
        if (res.ok) { b.greetedAt = new Date().toISOString(); delete b.greetError; remember(wa(s).sent, res.id); addOwnerMessage(s, b, pick.variant.text, { channel: "whatsapp (automatic first reply)" }); audit(s, "WhatsApp", "wa.greeted", `${b.code}: automatic first reply in ${pick.variant.label}`); }
        else { b.greetError = res.error; audit(s, "WhatsApp", "wa.greet_failed", `${b.code}: ${res.error}`); }
      });
      if (res.ok) out.greeted++;
      note = [rich.note, res.ok ? `Automatic first reply sent (${pick.variant.label}${pick.variant.auto ? ", translated automatically: check the wording on Settings" : ""}). The free window for an ad lead is now open.` : `Automatic first reply FAILED: ${res.error}. Reply from your phone within 24 hours.`].filter(Boolean).join(" ");
    } else note = [rich.note, `No automatic first reply: ${pick.why}.`].filter(Boolean).join(" ");
  }
  const latest = r.kind === "inquiry" || r.kind === "reply" ? { ...r, buyer: load().buyers?.[r.buyer.id] ?? r.buyer } : r;
  if (deps.push) await deps.push(latest, note); else await notifyOwner(`WhatsApp: ${r.buyer.code} wrote${note ? `. ${note}` : ""}`);
}

/** When the buyer last wrote, from the conversation. */
export const lastBuyerAt = (b: BuyerProfile) => [...(b.thread ?? [])].reverse().find((x) => x.from === "buyer")?.t ?? b.lastSeen;

/** Sends a reply the owner approved in the Leads bot. The bot then logs it like /sent (conversation, feedback). Refuses outside the 24-hour window instead of trying. */
export async function sendApproved(buyerId: string, text: string, deps: Deps = {}, now = Date.now()): Promise<{ ok: true; b: BuyerProfile } | { ok: false; error: string }> {
  const b = load().buyers?.[buyerId]; if (!b) return { ok: false, error: "Buyer not found." };
  if (b.doNotContact) return { ok: false, error: `${b.code} asked not to be contacted.` };
  const left = windowLeftH(lastBuyerAt(b), now);
  if (!left) return { ok: false, error: `The 24-hour window for ${b.code} is closed (the buyer last wrote ${lastBuyerAt(b).slice(0, 16).replace("T", " ")} UTC). WhatsApp only accepts a paid template now, so send this one from your phone (free) and log it with "I sent the suggestion".` };
  const to = b.phone?.enc ? openPhone(b.phone.enc) : null; if (!to) return { ok: false, error: `No WhatsApp number on file for ${b.code}.` };
  const res = await (deps.send ?? sendText)(to, text);
  if (!res.ok) { transact((s) => audit(s, "WhatsApp", "wa.send_failed", `${b.code}: ${res.error}`)); return { ok: false, error: res.error }; }
  const nb = transact((s) => { remember(wa(s).sent, res.id); const x = s.buyers![buyerId]; audit(s, "owner (Leads bot)", "wa.sent", `${x.code}: approved reply sent on WhatsApp`); return x; });
  return { ok: true, b: nb };
}
