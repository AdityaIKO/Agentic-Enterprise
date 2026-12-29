/** WhatsApp through YCloud, a company Meta lets connect a number that is already used in the WhatsApp Business app ("coexistence"). Meta offers that only
 *  through such partners, so the owner's own Meta app cannot do it. YCloud passes every message on to KCMAS; the app on the phone keeps working.
 *  This file only translates: YCloud's events become the same shape Meta's own webhook has, so everything behind it is shared. Field names follow
 *  YCloud's published SDK (1.17, November 2026). The key and the secret come from webapp/.env and are never logged or shown. */
import crypto from "node:crypto";
import { audit, load, transact } from "./store";
import type { ChatMsg } from "./leads/chats";

const API = () => (process.env.KCMAS_YCLOUD_API || "https://api.ycloud.com/v2").replace(/\/+$/, "");
export const EVENTS = ["whatsapp.inbound_message.received", "whatsapp.smb.message.echoes", "whatsapp.smb.history"];
export const ycloudKey = () => (process.env.YCLOUD_API_KEY ?? "").trim();
/** Our own number: from .env, or learned from the first message that came in. */
export const ownNumber = () => ((process.env.YCLOUD_FROM ?? "").replace(/\D/g, "") || load().wa?.own || "");
export const ycloudReady = () => !!ycloudKey() && !!ownNumber();

/** YCloud-Signature: t=1700000000,s=<hex of HMAC-SHA256 over "t.body">. Older than five minutes is refused, so a recorded request cannot be played again. */
export function ycloudSigned(raw: string, header: string | null, secret = (process.env.YCLOUD_WEBHOOK_SECRET ?? "").trim(), now = Date.now()): boolean {
  if (!secret || !header) return false; const part = Object.fromEntries(header.split(",").map((x) => { const i = x.indexOf("="); return [x.slice(0, i).trim(), x.slice(i + 1).trim()]; })), t = Number(part.t); if (!Number.isFinite(t) || Math.abs(now / 1000 - t) > 300) return false;
  const want = Buffer.from(crypto.createHmac("sha256", secret).update(`${part.t}.${raw}`, "utf8").digest("hex")), got = Buffer.from(part.s ?? ""); return want.length === got.length && crypto.timingSafeEqual(want, got);
}

const digits = (v: unknown) => String(v ?? "").replace(/\D/g, ""), secs = (v: unknown) => { const t = Date.parse(String(v ?? "")); return Number.isNaN(t) ? undefined : String(Math.floor(t / 1000)); };
const KINDS = ["text", "image", "video", "audio", "document", "button", "interactive"];
/** A YCloud message in Meta's shape. The file is fetched by its link, so the link takes the place of the id. */
function shape(m: any): any { const out: any = { id: m.wamid ?? m.id, type: m.type, timestamp: secs(m.sendTime ?? m.createTime) }; for (const k of KINDS) if (m[k]) out[k] = k === "text" || k === "button" || k === "interactive" ? m[k] : { ...m[k], id: m[k].link ?? m[k].id }; if (m.referral) out.referral = m.referral; return out; }
const words = (m: any): string => { const x = m[m.type] ?? {}; return String(m.type === "text" ? x.body ?? "" : m.type === "button" ? x.text ?? "" : m.type === "interactive" ? x.button_reply?.title ?? x.list_reply?.title ?? "" : ["image", "video", "audio", "document"].includes(m.type) ? `${x.caption ? `${x.caption}\n` : ""}[${m.type === "audio" ? "voice note" : m.type === "document" && x.filename ? `document "${x.filename}"` : m.type}: open it in WhatsApp]` : ""); };

export interface YEvent { payload?: unknown; own?: string; name?: string; from?: string; earlier?: { digits: string; name?: string; msg: ChatMsg } }
/** One event. payload goes the way of a normal webhook; earlier is a message from before the connection, which waits for the owner's word. Groups are left out. */
export function fromYCloud(e: any): YEvent {
  const wrap = (value: object) => ({ entry: [{ changes: [{ value }] }] }), i = e?.whatsappInboundMessage, o = e?.whatsappMessage;
  if (i?.groupId || o?.groupId || o?.recipientType === "group") return {};
  if (e?.type === "whatsapp.inbound_message.received" && i?.from) return { own: digits(i.to), from: digits(i.from), name: i.customerProfile?.name, payload: wrap({ messages: [{ ...shape(i), from: digits(i.from) }] }) };
  if (e?.type === "whatsapp.smb.message.echoes" && o?.to) return { own: digits(o.from), payload: wrap({ message_echoes: [{ ...shape(o), to: digits(o.to) }] }) };
  if (e?.type === "whatsapp.smb.history" && (i?.from || o?.to)) { const m = i ?? o, text = words(m).trim(), t = m.sendTime ?? m.createTime ?? e.createTime, other = i ? digits(i.from) : digits(o.to); return { own: i ? digits(i.to) : digits(o.from), ...(text && !Number.isNaN(Date.parse(t)) && other ? { earlier: { digits: other, name: m.customerProfile?.name, msg: { id: m.wamid ?? m.id, t: new Date(t).toISOString(), from: i ? "buyer" : "owner", text } } } : {}) }; }
  return {};
}

type Get = (url: string, init: RequestInit) => Promise<{ ok: boolean; status: number; json: () => Promise<any> }>;
export async function ycloud<T = any>(method: string, path: string, body?: unknown, o: { key?: string; fetch?: Get } = {}): Promise<T> {
  const key = o.key ?? ycloudKey(), r = await (o.fetch ?? (fetch as unknown as Get))(`${API()}${path}`, { method, headers: { "x-api-key": key, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(20000) }), j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = j?.error ?? j ?? {}; throw new Error(String(e.whatsappApiError?.message ?? e.message ?? `HTTP ${r.status}`).split(key).join("[key]").slice(0, 200)); } return j as T;
}
/** Sends one free text inside the 24-hour window, as the owner's own number. */
export async function ycloudText(to: string, body: string, f?: Get): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  try { const j = await ycloud("POST", "/whatsapp/messages/sendDirectly", { from: `+${ownNumber()}`, to: `+${to}`, type: "text", text: { body, preview_url: false } }, { fetch: f }); if (j.status === "failed") return { ok: false, error: `WhatsApp refused it: ${j.errorMessage ?? j.errorCode ?? "no reason given"}` }; const id = j.wamid ?? j.id; return id ? { ok: true, id } : { ok: false, error: "WhatsApp gave no message id." }; }
  catch (e) { return { ok: false, error: `WhatsApp refused it: ${(e as Error).message}` }; }
}

interface Endpoint { id: string; url?: string; status?: string; secret?: string; enabledEvents?: string[] }
export const hookUrl = () => `${(process.env.PUBLIC_BASE_URL ?? "").replace(/\/+$/, "")}/api/whatsapp/ycloud`;
/** The address YCloud delivers to: found, made, or repaired. Returns the secret only when it is new. */
export async function connectHook(o: { key: string; url: string; fetch?: Get }): Promise<{ id: string; secret: string }> {
  const list = (await ycloud<{ items?: Endpoint[] }>("GET", "/webhookEndpoints?limit=100", undefined, o)).items ?? [], old = list.find((x) => x.url === o.url);
  if (old) { await ycloud("PATCH", `/webhookEndpoints/${old.id}`, { enabledEvents: EVENTS, status: "active" }, o); const r = await ycloud<Endpoint>("POST", `/webhookEndpoints/${old.id}/rotateSecret`, undefined, o); if (!r.secret) throw new Error("YCloud gave no secret for the address."); return { id: old.id, secret: r.secret }; }
  const e = await ycloud<Endpoint>("POST", "/webhookEndpoints", { url: o.url, enabledEvents: EVENTS, description: "KCMAS", status: "active" }, o); if (!e.secret) throw new Error("YCloud gave no secret for the address."); return { id: e.id, secret: e.secret };
}
const g = globalThis as unknown as { __ycloudLooked?: number };
/** When the Mac was closed for long, YCloud stops delivering to its address. Looked at every quarter of an hour, and switched on again. */
export async function ycloudTick(o: { now?: number; fetch?: Get } = {}): Promise<"off" | "fine" | "woken"> {
  const now = o.now ?? Date.now(); if (!ycloudKey() || !process.env.PUBLIC_BASE_URL || (g.__ycloudLooked && now - g.__ycloudLooked < 15 * 60000)) return "off"; g.__ycloudLooked = now;
  const e = (await ycloud<{ items?: Endpoint[] }>("GET", "/webhookEndpoints?limit=100", undefined, o)).items?.find((x) => x.url === hookUrl()); if (!e || e.status === "active") return "fine";
  await ycloud("PATCH", `/webhookEndpoints/${e.id}`, { status: "active" }, o); transact((s) => audit(s, "WhatsApp", "wa.delivery_on", "YCloud had stopped delivering (the Mac was closed for long): switched on again")); return "woken";
}
