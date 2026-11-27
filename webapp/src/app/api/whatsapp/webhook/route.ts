import { NextResponse } from "next/server";
import { verifySignature } from "@/lib/whatsapp";
import { handleWebhook } from "@/lib/leads/wa-flow";
import { pushBuyerCard } from "@/lib/leads/bot";

export const dynamic = "force-dynamic";

/** Meta's one-time handshake when you register the webhook. */
export function GET(req: Request) {
  const u = new URL(req.url);
  if (u.searchParams.get("hub.mode") === "subscribe" && process.env.WHATSAPP_VERIFY_TOKEN && u.searchParams.get("hub.verify_token") === process.env.WHATSAPP_VERIFY_TOKEN) return new Response(u.searchParams.get("hub.challenge") ?? "", { status: 200 });
  return new Response("forbidden", { status: 403 });
}

/** Buyer messages and the owner's own app replies (subscribe the "messages" and "smb_message_echoes" fields).
 *  The signature must match. The work (reading, the automatic first reply, the Leads bot card) runs after the 200, so Meta does not time out
 *  and retry; retried ids are skipped anyway (leads/wa-flow.ts). */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifySignature(raw, req.headers.get("x-hub-signature-256"), process.env.WHATSAPP_APP_SECRET ?? "")) return new Response("bad signature", { status: 401 });
  let payload: unknown; try { payload = JSON.parse(raw); } catch { return new Response("bad json", { status: 400 }); }
  void handleWebhook(payload, { push: pushBuyerCard }).catch(() => undefined);   // errors are written to the audit log and Division 7 inside
  return NextResponse.json({ ok: true });
}
