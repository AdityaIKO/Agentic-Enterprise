/** WhatsApp through Meta's official Cloud API, on the owner's WhatsApp Business number (connected by "coexistence", so the phone app keeps working).
 *  Receiving (webhook, always on once WHATSAPP_APP_SECRET is set):
 *   - buyer messages: text, button replies, captions, and a note for voice notes and files (not transcribed);
 *   - "echoes" of what the owner sent from the WhatsApp Business app, so the conversation stays complete without pasting.
 *   Every request is checked against Meta's HMAC signature, so nobody else can post fake "buyer messages".
 *  Meta connects a number that lives in the WhatsApp Business app only through a partner. With YCloud (ycloud.ts) the same messages come in and go out
 *  another way; everything after the first step is this file and leads/wa-flow.ts.
 *  Sending (only when YCloud is set up, or WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID are set), three cases and no others:
 *   - the automatic first reply to a new buyer, from wording the owner approved once (leads/greet.ts);
 *   - a reply the owner approved in the Leads bot with "Send on WhatsApp";
 *   - a reply the owner sends from the WhatsApp page.
 *   Free-form text only, and only inside the 24-hour window after the buyer's last message (Meta's rule; outside it the API refuses
 *   free-form text). Templates are not used, so nothing here starts a paid conversation.
 *  Cost (Meta, from 1 October 2026): received messages are free; replies to a buyer who came from a Click-to-WhatsApp ad are free while the
 *  free entry window is open; other replies sent through the API come out of 1,000 free per month, then a small fee per message.
 *  Messages the owner sends from the phone app are free and not counted. The token is never logged or shown. */
import crypto from "node:crypto";
import { ycloudKey, ycloudReady, ycloudText } from "./ycloud";

export function verifySignature(rawBody: string, header: string | null, appSecret: string): boolean {
  if (!header || !appSecret || !header.startsWith("sha256=")) return false;
  const want = crypto.createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");
  const got = header.slice(7);
  return got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

export interface InboundText { id: string; from: string; fromMasked: string; text: string; timestamp?: string; kind: "text" | "voice" | "media"; media?: { id: string; mime: string; type: string; caption?: string }; referral?: { source?: string; headline?: string; adId?: string } }
export interface CallEvent { id: string; from: string; event: string; timestamp?: string }
export interface Echo { id: string; to: string; text: string; timestamp?: string }
const mask = (wa: string) => (wa.length > 4 ? `${wa.slice(0, 2)}${"•".repeat(Math.max(0, wa.length - 6))}${wa.slice(-4)}` : "••••");
const iso = (ts?: string) => (ts && /^\d+$/.test(ts) ? new Date(Number(ts) * 1000).toISOString() : undefined);
export const isoOf = iso;

function bodyOf(m: any): { text: string; kind: InboundText["kind"] } | null {
  switch (m?.type) {
    case "text": return typeof m.text?.body === "string" ? { text: m.text.body, kind: "text" } : null;
    case "button": return typeof m.button?.text === "string" ? { text: m.button.text, kind: "text" } : null;
    case "interactive": { const t = m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title; return typeof t === "string" ? { text: t, kind: "text" } : null; }
    case "audio": return { text: m.audio?.voice ? "[voice note: listen in WhatsApp; not transcribed]" : "[audio file: listen in WhatsApp]", kind: "voice" };
    case "image": case "video": case "document": {
      const cap = m[m.type]?.caption; const what = m.type === "document" ? `document${m.document?.filename ? ` "${String(m.document.filename).slice(0, 80)}"` : ""}` : m.type;
      return { text: cap ? `${cap}\n[${what} attached: open it in WhatsApp]` : `[${what} attached: open it in WhatsApp]`, kind: cap ? "text" : "media" };
    }
    default: return null;
  }
}

/** Buyer messages and owner echoes from a webhook payload. Status updates (sent, delivered, read) and unknown types are counted, not used. */
export function extractInbound(payload: any): { texts: InboundText[]; echoes: Echo[]; calls: CallEvent[]; ignored: number } {
  const texts: InboundText[] = [], echoes: Echo[] = [], calls: CallEvent[] = []; let ignored = 0;
  for (const e of payload?.entry ?? []) for (const c of e?.changes ?? []) {
    const v = c?.value ?? {};
    for (const m of v.messages ?? []) {
      const b = bodyOf(m), from = String(m?.from ?? "").replace(/\D/g, "");
      if (!b || typeof m?.id !== "string" || !from) { ignored++; continue; }
      const ref = m.referral ? { source: m.referral.source_type ?? m.referral.source_url, headline: m.referral.headline, adId: m.referral.source_id } : undefined;   // set when the chat came from a Click-to-WhatsApp ad
      const md = ["audio", "image", "video", "document"].includes(m.type) && m[m.type]?.id ? { id: String(m[m.type].id), mime: String(m[m.type].mime_type ?? ""), type: m.type === "audio" && m.audio?.voice ? "voice" : m.type, ...(m[m.type].caption ? { caption: String(m[m.type].caption).slice(0, 1000) } : {}) } : undefined;
      texts.push({ id: m.id, from, fromMasked: mask(from), text: b.text.slice(0, 4000), timestamp: m.timestamp, kind: b.kind, ...(md ? { media: md } : {}), ...(ref ? { referral: ref } : {}) });
    }
    for (const m of v.message_echoes ?? []) {                 // field "smb_message_echoes": sent from the WhatsApp Business app on the same number
      const b = bodyOf(m), to = String(m?.to ?? "").replace(/\D/g, "");
      if (!b || typeof m?.id !== "string" || !to) { ignored++; continue; }
      echoes.push({ id: m.id, to, text: b.text.slice(0, 4000), timestamp: m.timestamp });
    }
    for (const k of v.calls ?? []) {                          // field "calls": only when the Calling API is enabled on the number
      const from = String(k?.from ?? k?.wa_id ?? "").replace(/\D/g, ""); if (!from || typeof k?.id !== "string") { ignored++; continue; }
      calls.push({ id: k.id, from, event: String(k.event ?? k.status ?? "connect").toLowerCase(), timestamp: k.timestamp });
    }
    ignored += (v.statuses ?? []).length;
  }
  return { texts, echoes, calls, ignored };
}

// ---------------------------------------------------------------- sending

export const WINDOW_H = 24;
export const GRAPH_VERSION = () => (process.env.WHATSAPP_GRAPH_VERSION ?? "").trim() || "v23.0";
export const canSend = () => ycloudReady() || !!(process.env.WHATSAPP_TOKEN ?? "").trim() && !!(process.env.WHATSAPP_PHONE_NUMBER_ID ?? "").trim();
/** Hours left in the 24-hour window after the buyer's last message, or 0 when it is closed. */
export function windowLeftH(lastBuyerAt: string | undefined, now = Date.now()): number {
  if (!lastBuyerAt) return 0; const left = WINDOW_H - (now - Date.parse(lastBuyerAt)) / 3600000; return left > 0 ? Math.round(left * 10) / 10 : 0;
}
export type SendResult = { ok: true; id: string } | { ok: false; error: string };
export type Fetch = (url: string, init: RequestInit) => Promise<{ ok: boolean; status: number; json: () => Promise<any> }>;

/** Sends one free-form text message. The caller checks the window first; Meta refuses free-form text outside it anyway. */
export async function sendText(toDigits: string, body: string, f: Fetch = fetch as unknown as Fetch): Promise<SendResult> {
  const token = (process.env.WHATSAPP_TOKEN ?? "").trim(), pid = (process.env.WHATSAPP_PHONE_NUMBER_ID ?? "").trim();
  if (!ycloudReady() && (!token || !pid)) return { ok: false, error: "Sending is off: WhatsApp is not connected (npm run whatsapp:setup)." };
  if (!/^\d{7,15}$/.test(toDigits)) return { ok: false, error: "No valid number for this buyer." };
  const text = body.trim().slice(0, 4096); if (!text) return { ok: false, error: "Empty message." };
  if (ycloudReady()) return ycloudText(toDigits, text, f);
  try {
    const r = await f(`https://graph.facebook.com/${GRAPH_VERSION()}/${encodeURIComponent(pid)}/messages`, {
      method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to: toDigits, type: "text", text: { preview_url: false, body: text } }),
      signal: AbortSignal.timeout(10000),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = j?.error ?? {}; const why = e.code === 131047 ? "the 24-hour window is closed (send it from your phone, or a template is needed)" : String(e.message ?? `HTTP ${r.status}`).split(token).join("[token]").slice(0, 200); return { ok: false, error: `WhatsApp refused it: ${why}` }; }
    const id = j?.messages?.[0]?.id; return id ? { ok: true, id } : { ok: false, error: "WhatsApp gave no message id." };
  } catch (e) { return { ok: false, error: `Could not reach WhatsApp: ${String((e as Error).message ?? e).split(token).join("[token]").slice(0, 200)}` }; }
}

/** Downloads a file a buyer sent (voice note, picture). Two steps, both with the token: the media id gives a short-lived URL, the URL gives the bytes. */
export type MediaFetch = (url: string, init: RequestInit) => Promise<{ ok: boolean; status: number; json: () => Promise<any>; arrayBuffer?: () => Promise<ArrayBuffer> }>;
export async function downloadMedia(id: string, f: MediaFetch = fetch as unknown as MediaFetch, maxBytes = 16 * 1024 * 1024): Promise<{ ok: true; data: Buffer; mime: string } | { ok: false; error: string }> {
  if (/^https:\/\/([\w-]+\.)*ycloud\.com\//.test(id)) {                                                    // YCloud gives the link itself; its key only goes to YCloud
    try { const b = await f(id, { headers: { "x-api-key": ycloudKey() }, signal: AbortSignal.timeout(30000) }); if (!b.ok || !b.arrayBuffer) return { ok: false, error: `download failed (HTTP ${b.status})` }; const data = Buffer.from(await b.arrayBuffer()); return data.length > maxBytes ? { ok: false, error: "file too large to read automatically" } : { ok: true, data, mime: "" }; } catch (e) { return { ok: false, error: `download failed: ${(e as Error).message}`.split(ycloudKey() || "\n").join("[key]").slice(0, 200) }; }
  }
  const token = (process.env.WHATSAPP_TOKEN ?? "").trim(); if (!token) return { ok: false, error: "WHATSAPP_TOKEN is not set, so the file cannot be fetched." };
  const hide = (t: string) => t.split(token).join("[token]").slice(0, 200);
  try {
    const a = await f(`https://graph.facebook.com/${GRAPH_VERSION()}/${encodeURIComponent(id)}`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10000) });
    const j = await a.json().catch(() => ({}));
    if (!a.ok || typeof j?.url !== "string") return { ok: false, error: hide(`media lookup failed: ${j?.error?.message ?? `HTTP ${a.status}`}`) };
    if (Number(j.file_size) > maxBytes) return { ok: false, error: "file too large to read automatically" };
    if (!/^https:\/\/[^/]*(fbcdn\.net|facebook\.com|whatsapp\.net)\//.test(j.url)) return { ok: false, error: "unexpected media host" };   // the token only goes to Meta
    const b = await f(j.url, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30000) });
    if (!b.ok || !b.arrayBuffer) return { ok: false, error: `download failed (HTTP ${b.status})` };
    const data = Buffer.from(await b.arrayBuffer()); if (data.length > maxBytes) return { ok: false, error: "file too large to read automatically" };
    return { ok: true, data, mime: String(j.mime_type ?? "") };
  } catch (e) { return { ok: false, error: hide(`download failed: ${(e as Error).message ?? e}`) }; }
}

/** Optional push to your own phone (for example an ntfy.sh topic). Off unless NOTIFY_URL is set. */
export async function notifyOwner(msg: string) {
  const url = process.env.NOTIFY_URL; if (!url) return;
  try { await fetch(url, { method: "POST", body: msg, signal: AbortSignal.timeout(4000) }); } catch { /* notification is best-effort */ }
}
