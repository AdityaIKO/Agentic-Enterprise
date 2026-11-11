/** Inbound-only WhatsApp receiver helpers (WhatsApp Business Platform / Cloud API webhooks, the official route).
 *  The app only READS messages that Meta pushes to the webhook. It never sends anything: replies stay with the owner (copy the approved draft into WhatsApp).
 *  Every request is verified with Meta's HMAC signature, so nobody else can post fake "buyer messages" to the endpoint. */
import crypto from "node:crypto";

export function verifySignature(rawBody: string, header: string | null, appSecret: string): boolean {
  if (!header || !appSecret || !header.startsWith("sha256=")) return false;
  const want = crypto.createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");
  const got = header.slice(7);
  return got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

export interface InboundText { id: string; fromMasked: string; text: string; timestamp?: string }
const mask = (wa: string) => (wa.length > 4 ? `${wa.slice(0, 2)}${"•".repeat(Math.max(0, wa.length - 6))}${wa.slice(-4)}` : "••••");

/** Pull text messages out of a webhook payload. Other types (images, audio, status updates) are ignored here and counted by the caller. */
export function extractInbound(payload: any): { texts: InboundText[]; ignored: number } {
  const texts: InboundText[] = []; let ignored = 0;
  for (const e of payload?.entry ?? []) for (const c of e?.changes ?? []) for (const m of c?.value?.messages ?? []) {
    if (m?.type === "text" && typeof m?.text?.body === "string" && typeof m?.id === "string") texts.push({ id: m.id, fromMasked: mask(String(m.from ?? "")), text: m.text.body.slice(0, 4000), timestamp: m.timestamp });
    else ignored++;
  }
  return { texts, ignored };
}

/** Optional push to your own phone (for example an ntfy.sh topic or a Telegram bot URL). Off unless NOTIFY_URL is set. */
export async function notifyOwner(msg: string) {
  const url = process.env.NOTIFY_URL; if (!url) return;
  try { await fetch(url, { method: "POST", body: msg, signal: AbortSignal.timeout(4000) }); } catch { /* notification is best-effort */ }
}
