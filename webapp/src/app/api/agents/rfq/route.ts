import { NextResponse } from "next/server";
import { transactAsync } from "@/lib/store";
import { intakeMessage } from "@/lib/agents/intake";
import { logLeadMessage } from "@/lib/agents/leadin";

export const dynamic = "force-dynamic";

/** A pasted buyer message. With a WhatsApp number it goes through the lead log (same buyer for the same number; a reply from a known buyer is logged as a reply). */
export async function POST(req: Request) {
  const { text, channel, phone } = (await req.json().catch(() => ({}))) as { text?: string; channel?: "email" | "whatsapp" | "web-form"; phone?: string };
  if (phone && phone.trim()) {
    if (!text || text.trim().length < 2) return NextResponse.json({ error: "Paste the buyer's message." }, { status: 400 });
    const r = await transactAsync((s) => logLeadMessage(s, phone, text, { channel: channel ?? "whatsapp" }));
    if (r.kind === "error") return NextResponse.json({ error: r.error }, { status: 400 });
    if (r.kind === "inquiry") return NextResponse.json({ id: r.inquiry.id, buyer: r.buyer?.code, masked: r.masked });
    return NextResponse.json({ kind: r.kind, buyerId: r.buyer?.id, buyer: r.buyer?.code, masked: r.masked });
  }
  if (!text || text.trim().length < 10) return NextResponse.json({ error: "Paste the buyer's message (at least a sentence)." }, { status: 400 });
  const inq = await transactAsync((s) => intakeMessage(s, text, channel ?? "unknown"));
  return NextResponse.json({ id: inq.id });
}
