import { NextResponse } from "next/server";
import { load, transact, transactAsync, audit } from "@/lib/store";
import { logKnownBuyerMessage } from "@/lib/agents/leadin";
import { addOwnerMessage, blanksIn } from "@/lib/leads/conversation";
import { assistReply } from "@/lib/leads/assist";
import { readOf, sitOf } from "@/lib/leads/bot";
import { readLines } from "@/lib/leads/think";
import { recordSent } from "@/lib/feedback";

export const dynamic = "force-dynamic";

/** Stop or allow follow-ups for one buyer. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const b = (await req.json().catch(() => ({}))) as { doNotContact?: boolean };
  if (typeof b.doNotContact !== "boolean") return NextResponse.json({ error: "doNotContact must be true or false" }, { status: 400 });
  const r = transact((s) => { const x = s.buyers?.[id]; if (!x) return false; x.doNotContact = b.doNotContact; audit(s, "owner", b.doNotContact ? "buyer.do_not_contact" : "buyer.contact_allowed", x.code ?? x.id); return true; });
  return r ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "not found" }, { status: 404 });
}

/** The conversation from the buyer's page: log a buyer message ("in") or what you sent ("sent"), or ask for a suggested reply ("suggest", with optional words to translate). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const b = (await req.json().catch(() => ({}))) as { action?: string; text?: string };
  const buyer = load().buyers?.[id]; if (!buyer) return NextResponse.json({ error: "not found" }, { status: 404 });
  const text = (b.text ?? "").trim();
  if (b.action === "in") {
    if (!buyer.code) return NextResponse.json({ error: "This buyer has no code yet." }, { status: 400 });
    const r = await transactAsync((s) => logKnownBuyerMessage(s, buyer.code!, text));
    if (r.kind === "error") return NextResponse.json({ error: r.error }, { status: 400 });
    return NextResponse.json({ kind: r.kind, signals: r.kind === "duplicate" ? [] : r.read.signals, inquiry: r.kind === "inquiry" ? r.inquiry.id : undefined });
  }
  if (b.action === "sent") {
    if (text.length < 2) return NextResponse.json({ error: "Paste what you sent." }, { status: 400 });
    const blanks = blanksIn(text); if (blanks.length) return NextResponse.json({ error: `Still has ${blanks.join(", ")}: fill ${blanks.length > 1 ? "them" : "it"} in, then paste what you actually sent.` }, { status: 400 });
    const fb = transact((s) => { const x = s.buyers?.[id]; if (!x) return null; addOwnerMessage(s, x, text.slice(0, 4000)); return recordSent(s, x.id, text); });
    return NextResponse.json({ ok: true, feedback: fb?.kind });
  }
  if (b.action === "suggest") {                              // same as the Leads bot: think the conversation through first, then draft
    const read = await readOf(buyer, text || undefined);
    const a = await assistReply(buyer, load().settings, { instruction: text || undefined, situations: sitOf(buyer), read });
    if (a.ok && a.draft) transact((s) => { const x = s.buyers?.[id]; if (x) x.suggestion = { t: new Date().toISOString(), text: a.draft! }; });
    return NextResponse.json({ ...a, read: read ? readLines(read) : undefined });
  }
  return NextResponse.json({ error: "unknown action" }, { status: 400 });
}
