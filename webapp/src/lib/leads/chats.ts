/** WhatsApp conversations as a whole: putting an existing one on file, chats that wait for the owner's word, and numbers that are not buyers.
 *  The business number also gets suppliers, forwarders and family. They must not become "leads", and their messages are not kept. So a new number from
 *  Indonesia, every chat from before the connection, and chats the owner started himself wait in a list of their own (data/wa-waiting.json, numbers sealed
 *  like everywhere else) until he says "buyer" or "not a buyer". A new number from abroad that writes to us counts as a buyer at once, as before. */
import fs from "node:fs";
import path from "node:path";
import type { BuyerProfile, Store } from "../types";
import { audit, dataFile, load, transact, transactAsync } from "../store";
import { normalisePhone, openPhone, phoneBuyerId, phoneHash, sealPhone } from "../contacts";
import { asksForGoods, logLeadMessage } from "../agents/leadin";
import { syncLeads } from "../agents/registry";
import { ownerMoves, rescore, THREAD_MAX, TEXT_MAX, type ThreadMsg } from "./conversation";

export interface ChatMsg { t: string; from: "buyer" | "owner"; text: string; id?: string }
export interface Held { hash: string; masked: string; enc: string; name?: string; msgs: ChatMsg[]; last: string }
const FILE = () => path.join(path.dirname(dataFile()), "wa-waiting.json"), KEEP = 200, MOST = 1500, DAYS = 200;
/** Kept in memory and written half a second later: right after the connection thousands of old messages arrive one by one. */
type Mem = { file: string; map: Record<string, Held>; stamp: string; timer?: ReturnType<typeof setTimeout> };
const g = globalThis as unknown as { __waHeld?: Mem; __waHeldExit?: boolean };
const stampOf = (f: string) => { try { const st = fs.statSync(f); return `${st.mtimeMs}:${st.size}`; } catch { return ""; } };
function read(): Record<string, Held> {
  const file = FILE(), m = g.__waHeld; if (m && m.file === file && (m.timer || m.stamp === stampOf(file))) return m.map;
  let map: Record<string, Held> = {}; try { map = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, Held>; } catch { /* none yet */ } g.__waHeld = { file, map, stamp: stampOf(file) }; return map;
}
export function flushHeld(): void {
  const m = g.__waHeld; if (!m?.timer) return; clearTimeout(m.timer); m.timer = undefined;
  fs.mkdirSync(path.dirname(m.file), { recursive: true }); const tmp = `${m.file}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(m.map), { mode: 0o600 }); fs.renameSync(tmp, m.file); m.stamp = stampOf(m.file);
}
function write(map: Record<string, Held>) { const m = (g.__waHeld ??= { file: FILE(), map, stamp: "" }); m.map = map; m.timer ??= setTimeout(() => { try { flushHeld(); } catch { /* tried again with the next message */ } }, 500); if (!g.__waHeldExit) { g.__waHeldExit = true; process.once("exit", () => { try { flushHeld(); } catch { /* the disk is full or gone */ } }); } }
const same = (a: { from: string; text: string; t: string }, b: { from: string; text: string; t: string }) => a.from === b.from && a.text.slice(0, TEXT_MAX).trim() === b.text.slice(0, TEXT_MAX).trim() && Math.abs(Date.parse(a.t) - Date.parse(b.t)) < 3 * 60000;
const byTime = (a: { t: string }, b: { t: string }) => a.t.localeCompare(b.t);

export const notBuyer = (s: Pick<Store, "wa">, digits: string) => !!s.wa?.no?.includes(phoneHash(digits));
export const buyerOfNumber = (s: Pick<Store, "buyers">, digits: string): BuyerProfile | undefined => s.buyers?.[phoneBuyerId(phoneHash(digits))];
/** Does an unknown number that writes to us have to wait for the owner's word? Buyers sit abroad; Indonesian numbers are mostly suppliers, forwarders and family. */
export const mustWait = (digits: string) => digits.startsWith("62");

/** Keeps messages of a chat that waits for a decision. */
export function hold(digits: string, msgs: ChatMsg[], name?: string): void {
  const p = sealPhone(digits), all = read(), h = (all[p.hash] ??= { hash: p.hash, masked: p.masked, enc: p.enc, msgs: [], last: "" }); if (name) h.name = name.slice(0, 80);
  for (const m of msgs) if (!h.msgs.some((x) => (m.id && x.id === m.id) || same(x, m))) h.msgs.push({ ...m, text: m.text.slice(0, TEXT_MAX) });
  h.msgs = h.msgs.sort(byTime).slice(-KEEP); h.last = h.msgs.at(-1)?.t ?? h.last;
  const old = new Date(Date.now() - DAYS * 86400000).toISOString(); write(Object.fromEntries(Object.entries(all).filter(([, x]) => x.last >= old).sort((a, b) => b[1].last.localeCompare(a[1].last)).slice(0, MOST)));
}
export interface HeldLine { hash: string; masked: string; name?: string; n: number; last: string; text: string; likely: boolean }
/** What waits, the likely buyers first. likely: they wrote about goods, or the number is not from Indonesia. */
export function heldChats(): HeldLine[] {
  return Object.values(read()).filter((h) => h.msgs.length).map((h) => { const theirs = h.msgs.filter((m) => m.from === "buyer"); return { hash: h.hash, masked: h.masked, name: h.name, n: h.msgs.length, last: h.last, text: (theirs.at(-1) ?? h.msgs.at(-1))!.text.slice(0, 160), likely: theirs.length > 0 && !h.masked.startsWith("+62") && theirs.some((m) => asksForGoods(m.text)) }; }).sort((a, b) => Number(b.likely) - Number(a.likely) || b.last.localeCompare(a.last));
}
export const heldCount = () => Object.keys(read()).length;
function drop(hash: string): Held | undefined { const all = read(), h = all[hash]; if (h) { delete all[hash]; write(all); } return h; }

export type Added = { ok: true; id: string; added: number; inquiry?: string } | { ok: false; error: string };
/** Puts a whole conversation on file. What the buyer wrote lately is read once, as one text, so an old chat costs one reading and makes one inquiry. */
export async function addChat(phone: string, msgs: ChatMsg[], o: { name?: string; channel?: string; by?: string } = {}): Promise<Added> {
  const ph = normalisePhone(phone); if (!ph.ok) return { ok: false, error: ph.error }; const hash = phoneHash(ph.digits), id = phoneBuyerId(hash), s0 = load(), was = s0.buyers?.[id], channel = o.channel ?? "whatsapp (earlier chat)";
  const list = msgs.filter((m) => m.text.trim() && !Number.isNaN(Date.parse(m.t))).sort(byTime), fresh = list.filter((m) => !was?.thread?.some((x) => same(x, m) || (m.id && x.ref === m.id))); if (!list.length) return { ok: false, error: "There is no message in it." };
  const theirs = fresh.filter((m) => m.from === "buyer"); if (!was && !theirs.length) return { ok: false, error: "They have not written anything yet, so there is no buyer to put on file." }; if (!fresh.length) return { ok: true, id, added: 0 };
  let inquiry: string | undefined;
  if (theirs.length) {
    const end = Date.parse(theirs.at(-1)!.t); let words = ""; for (const m of [...theirs].reverse()) { if (end - Date.parse(m.t) > 60 * 86400000 || words.length + m.text.length > 3500) break; words = words ? `${m.text}\n${words}` : m.text; } words ||= theirs.at(-1)!.text.slice(0, 3500); if (words.trim().length < 2) words = `${words} .`;
    const r = await transactAsync((s) => logLeadMessage(s, ph.digits, words, { channel: "whatsapp", at: theirs.at(-1)!.t })); if (r.kind === "error") return { ok: false, error: r.error };
    if (r.kind !== "duplicate") { if (r.kind === "inquiry") inquiry = r.inquiry.id; const ref = r.kind === "inquiry" ? r.inquiry.source?.messageId : r.messageId, blob = r.text; transact((s) => { const b = s.buyers?.[id]; if (b?.thread) b.thread = b.thread.filter((m) => !(m.ref === ref && m.text === blob.slice(0, TEXT_MAX))); }); }   // the joined text was only for reading: the single messages take its place
  }
  transact((s) => {
    const b = s.buyers![id]; b.thread = [...(b.thread ?? []), ...fresh.map((m): ThreadMsg => ({ t: m.t, from: m.from, text: m.text.slice(0, TEXT_MAX), channel, ...(m.id ? { ref: m.id } : {}) }))].sort(byTime).slice(-THREAD_MAX);
    for (const m of fresh) if (m.from === "owner") ownerMoves(b, m.text, m.t); if (list[0].t < b.firstSeen) b.firstSeen = list[0].t; if (b.thread.at(-1)!.t > b.lastSeen || !was) b.lastSeen = theirs.at(-1)?.t ?? b.lastSeen; if (o.name && !b.alias && !/^\+?[\d\s().-]+$/.test(o.name)) b.alias = o.name.slice(0, 80);
    if (s.wa?.no) s.wa.no = s.wa.no.filter((x) => x !== hash); rescore(s, b); audit(s, o.by ?? "owner", "chat.added", `${b.code ?? b.id}: ${fresh.length} earlier messages, ${list[0].t.slice(0, 10)} to ${list.at(-1)!.t.slice(0, 10)}`); syncLeads(s);
  });
  drop(hash); return { ok: true, id, added: fresh.length, inquiry };
}
/** A waiting chat is a buyer after all. */
export async function heldIsBuyer(hash: string): Promise<Added> { const h = read()[hash], to = h && openPhone(h.enc); return h && to ? addChat(to.startsWith("+") ? to : `+${to}`, h.msgs, { name: h.name }) : { ok: false, error: "This chat is no longer waiting." }; }
/** What was said before a new buyer wrote (messages the owner sent first) joins the conversation. */
export function joinHeld(digits: string): void {
  const h = drop(phoneHash(digits)); if (!h?.msgs.length) return;
  transact((s) => { const b = buyerOfNumber(s, digits); if (!b) return; if (h.name && !b.alias) b.alias = h.name; b.thread = [...h.msgs.filter((m) => !b.thread?.some((x) => same(x, m))).map((m): ThreadMsg => ({ t: m.t, from: m.from, text: m.text, channel: "whatsapp (earlier chat)" })), ...(b.thread ?? [])].sort(byTime).slice(-THREAD_MAX); for (const m of h.msgs) if (m.from === "owner") ownerMoves(b, m.text, m.t); });
}

/** Not a buyer: the number is remembered only as a code that cannot be read back, its messages are let go, and new ones are not kept. */
export function heldIsNoBuyer(hash: string): boolean { const h = drop(hash); transact((s) => forget(s, hash)); return !!h; }
function forget(s: Store, hash: string) { const w = (s.wa ??= { seen: [], sent: [] }); if (!(w.no ??= []).includes(hash)) w.no.push(hash); audit(s, "owner", "chat.not_a_buyer", "a WhatsApp number was marked as not a buyer: its messages are no longer kept"); }
/** Takes a wrongly made buyer out again, with the inquiries and suggestions that came from the chat. One with an order stays. */
export function buyerIsNoBuyer(s: Store, id: string): void {
  const b = s.buyers?.[id]; if (!b?.phone) throw new Error("This chat has no WhatsApp number."); if (s.orders.some((o) => o.buyerId === id)) throw new Error("This buyer has an order, so the chat stays.");
  const inq = new Set(s.inquiries.filter((i) => i.source?.phoneHash === b.phone!.hash).map((i) => i.id)); s.inquiries = s.inquiries.filter((i) => !inq.has(i.id));
  s.proposals = s.proposals.filter((p) => { const d = (p.action.data ?? {}) as { buyerId?: string; inquiryId?: string }; return !(p.status === "pending" && (d.buyerId === id || (d.inquiryId && inq.has(d.inquiryId)))); });
  for (const [k, r] of Object.entries(s.leadRecords ?? {})) if (r.buyerId === id) delete s.leadRecords![k]; const hash = b.phone.hash; delete s.buyers![id]; forget(s, hash);
}
