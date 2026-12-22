import { NextResponse } from "next/server";
import { transact } from "@/lib/store";
import { markPaid, markUnpaid } from "@/lib/sales/progress";

export const dynamic = "force-dynamic";
/** The owner saw the money in his bank account (or takes a wrong click back). */
export async function POST(req: Request) {
  const { invoiceId, undo } = (await req.json().catch(() => ({}))) as { invoiceId?: string; undo?: boolean };
  try { return NextResponse.json({ ok: true, note: transact((s) => (undo ? markUnpaid : markPaid)(s, String(invoiceId ?? ""))) }); } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 400 }); }
}
