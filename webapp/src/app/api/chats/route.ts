import { NextResponse } from "next/server";
import { load, transact } from "@/lib/store";
import { addChat, buyerIsNoBuyer, heldCount, heldIsBuyer, heldIsNoBuyer, type ChatMsg } from "@/lib/leads/chats";
import { addOwnerMessage, blanksIn } from "@/lib/leads/conversation";
import { sendApproved } from "@/lib/leads/wa-flow";
import { recordSent } from "@/lib/feedback";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const no = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Has anything changed? The page asks every few seconds and only then loads again. */
export function GET() { const s = load(); return NextResponse.json({ stamp: `${s.wa?.lastIn ?? ""}|${s.rev ?? 0}|${heldCount()}` }); }

/** add: a chat put in by hand. yes / no: the owner's word on a waiting chat. drop: a buyer who is none. send: a reply the owner wrote or approved. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { act?: string; phone?: string; name?: string; msgs?: ChatMsg[]; hash?: string; id?: string; text?: string };
  if (b.act === "add") {
    if (!Array.isArray(b.msgs) || b.msgs.length > 20000) return no("This chat cannot be read.");
    const msgs = b.msgs.filter((m) => (m?.from === "buyer" || m?.from === "owner") && typeof m.text === "string" && typeof m.t === "string").map((m) => ({ t: m.t, from: m.from, text: m.text.slice(0, 4000) }));
    const r = await addChat(b.phone ?? "", msgs, { name: b.name }); return r.ok ? NextResponse.json(r) : no(r.error);
  }
  if (b.act === "yes" && b.hash) { const r = await heldIsBuyer(b.hash); return r.ok ? NextResponse.json(r) : no(r.error); }
  if (b.act === "no" && b.hash) return heldIsNoBuyer(b.hash) ? NextResponse.json({ ok: true }) : no("This chat is no longer waiting.", 404);
  if (b.act === "drop" && b.id) { try { transact((s) => buyerIsNoBuyer(s, b.id!)); return NextResponse.json({ ok: true }); } catch (e) { return no((e as Error).message); } }
  if (b.act === "send" && b.id) {
    const text = (b.text ?? "").trim().slice(0, 4000), blanks = blanksIn(text); if (text.length < 2) return no("Write the message first."); if (blanks.length) return no(`Still has ${blanks.join(", ")}: fill it in first.`);
    const r = await sendApproved(b.id, text); if (!r.ok) return no(r.error); transact((s) => { const x = s.buyers?.[b.id!]; if (x) { addOwnerMessage(s, x, text, { channel: "whatsapp (sent from KCMAS)" }); recordSent(s, x.id, text); } }); return NextResponse.json({ ok: true });
  }
  return no("act must be add, yes, no, drop or send");
}
