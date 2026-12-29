import { NextResponse } from "next/server";
import { transact } from "@/lib/store";
import { decide } from "@/lib/governance";
import { redraftAfterReject } from "@/lib/redraft";
import { REJECT_CODES, type RejectCode } from "@/lib/feedback";
import { actorOf } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/** Approve (optionally with the owner's edited text) or reject with a reason. A rejection gets one redraft from the same agent where that makes sense. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = (await req.json()) as { decision: "approved" | "rejected"; confirmLarge?: boolean; reason?: { code?: string; text?: string }; editedText?: string; send?: { agreed?: boolean; seen?: boolean } };
  if (b.decision !== "approved" && b.decision !== "rejected") return NextResponse.json({ error: "decision must be approved or rejected" }, { status: 400 });
  const code = REJECT_CODES.some((c) => c.id === b.reason?.code) ? (b.reason!.code as RejectCode) : "other";
  try {
    const p = transact((s) => decide(s, id, b.decision, actorOf(req.headers), { confirmLarge: !!b.confirmLarge, ...(b.send && typeof b.send === "object" ? { send: { agreed: b.send.agreed === true, seen: b.send.seen === true } } : {}), editedText: typeof b.editedText === "string" ? b.editedText.slice(0, 8000) : undefined,
      reason: b.decision === "rejected" ? { code, text: b.reason?.text?.trim().slice(0, 600) || undefined } : undefined }));
    const redraft = b.decision === "rejected" ? await redraftAfterReject(id) : undefined;
    return NextResponse.json({ ok: true, proposal: p, redraft });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
