import { NextResponse } from "next/server";
import { transact } from "@/lib/store";
import { actorOf } from "@/lib/auth/session";
import { sentByHand } from "@/lib/sales/contact";
import { handLetters, outreachOf } from "@/lib/sales/stand";
import { syncLeads } from "@/lib/agents/registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** "I sent it": an approved letter that waited for the owner's own hand is out. The company becomes contacted. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, b = (await req.json().catch(() => ({}))) as { step?: number }, who = actorOf(req.headers);
  try {
    const l = transact((s) => { const p = handLetters(s).find((x) => outreachOf(x).leadId === id && (outreachOf(x).step ?? 1) === (b.step ?? 1)); if (!p) throw new Error("This letter is not waiting for you any more"); const y = sentByHand(s, p, who); syncLeads(s); return { status: y.status, nextAction: y.nextAction }; });
    return NextResponse.json({ ok: true, ...l });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 400 }); }
}
