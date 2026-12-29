import { NextResponse } from "next/server";
import { fromYCloud, ycloudSigned } from "@/lib/ycloud";
import { takeEvent } from "@/lib/leads/wa-flow";
import { pushBuyerCard } from "@/lib/leads/bot";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** WhatsApp messages through YCloud. No login: the signature is the proof. The work runs after the answer, so YCloud does not time out and send twice. */
export async function POST(req: Request) {
  if (Number(req.headers.get("content-length") ?? 0) > 2_000_000) return new Response("too large", { status: 413 });
  const raw = await req.text(); if (!ycloudSigned(raw, req.headers.get("ycloud-signature"))) return new Response("bad signature", { status: 401 });
  let e: unknown; try { e = JSON.parse(raw); } catch { return new Response("bad json", { status: 400 }); }
  void takeEvent(fromYCloud(e), { push: pushBuyerCard }).catch(() => undefined);   // errors are written to the audit log inside
  return NextResponse.json({ ok: true });
}
