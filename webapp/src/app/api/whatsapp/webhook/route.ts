import { NextResponse } from "next/server";
import { load, save } from "@/lib/store";
import { intakeMessage } from "@/lib/agents/intake";
import { verifySignature, extractInbound, notifyOwner } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

/** Meta's one-time handshake when you register the webhook. */
export function GET(req: Request) {
  const u = new URL(req.url);
  if (u.searchParams.get("hub.mode") === "subscribe" && process.env.WHATSAPP_VERIFY_TOKEN && u.searchParams.get("hub.verify_token") === process.env.WHATSAPP_VERIFY_TOKEN) return new Response(u.searchParams.get("hub.challenge") ?? "", { status: 200 });
  return new Response("forbidden", { status: 403 });
}

/** Inbound messages. Signature must match; duplicates (Meta retries) are ignored; nothing is ever sent back. */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifySignature(raw, req.headers.get("x-hub-signature-256"), process.env.WHATSAPP_APP_SECRET ?? "")) return new Response("bad signature", { status: 401 });
  let payload: unknown; try { payload = JSON.parse(raw); } catch { return new Response("bad json", { status: 400 }); }
  const { texts, ignored } = extractInbound(payload);
  const s = load(); let created = 0;
  for (const m of texts) {
    if (s.inquiries.some((i) => i.source?.messageId === m.id)) continue;
    const inq = await intakeMessage(s, m.text, "whatsapp", m.fromMasked, m.id); created++;
    await notifyOwner(`New WhatsApp inquiry ${inq.id}: ${inq.parsed.category ?? "?"} ${inq.parsed.qtyT ?? "?"} t ${inq.parsed.country ?? ""}${inq.ai?.flags.length ? " (flagged)" : ""}`);
  }
  if (created) save(s);
  return NextResponse.json({ received: texts.length, created, ignoredNonText: ignored });          // 200 quickly so Meta does not retry
}
