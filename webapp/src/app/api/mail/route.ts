import { NextResponse } from "next/server";
import { transact } from "@/lib/store";
import { actorOf } from "@/lib/auth/session";
import { queue, sendNow, stopMail } from "@/lib/mail/outbox";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Letters KCMAS sends itself. stop: before it leaves. now: do not wait for the planned time. send: an approved letter that waited for the owner's own hand. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { act?: string; id?: string; ask?: { agreed?: boolean; seen?: boolean; fresh?: boolean; read?: boolean } }, id = String(b.id ?? ""), who = actorOf(req.headers);
  try {
    if (b.act === "stop") { transact((s) => stopMail(s, id, who)); return NextResponse.json({ ok: true, message: "Stopped. The letter waits under Decide again." }); }
    if (b.act === "now") { transact((s) => sendNow(s, id, who)); return NextResponse.json({ ok: true, message: "It goes out within a minute." }); }
    if (b.act === "send") {
      if (b.ask?.fresh !== true) throw new Error("Tick first that you have not sent it yourself. KCMAS cannot see your Gmail, and nobody should get it twice.");
      transact((s) => { const p = s.proposals.find((x) => x.id === id && x.status === "approved" && x.action.type === "send_outreach"), d = p?.action.data as { leadId?: string; step?: 1 | 2 | 3 } | undefined, l = s.leads.find((x) => x.id === d?.leadId); if (!p?.detail || !l) throw new Error("This letter is gone"); if (p.byHand && p.byHand.state !== "open") throw new Error("This letter is already marked as sent"); if (p.byHand?.renewed && b.ask?.read !== true) throw new Error("Read the new text first and tick it: KCMAS wrote it again after your yes."); queue(s, p, l, d!.step ?? 1, { agreed: b.ask?.agreed === true, seen: b.ask?.seen === true }); });
      return NextResponse.json({ ok: true, message: "Planned. You see it under Going out." });
    }
    return NextResponse.json({ error: "unknown action" }, { status: 400 });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 400 }); }
}
