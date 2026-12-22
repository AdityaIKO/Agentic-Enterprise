import { NextResponse } from "next/server";
import { transact } from "@/lib/store";
import { book, docDone, moveShipment, type Booking } from "@/lib/sales/progress";
import type { Shipment } from "@/lib/types";

export const dynamic = "force-dynamic";
/** booking: vessel and dates. document: one document done or open again. status: where the container is. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, b = (await req.json().catch(() => ({}))) as { booking?: Omit<Booking, "orderId">; document?: string; done?: boolean; status?: Shipment["status"] };
  try {
    const sh = transact((s) => { if (b.booking) return book(s, { ...b.booking, orderId: id }); if (b.document) return docDone(s, id, b.document, b.done !== false); if (b.status) return moveShipment(s, id, b.status); throw new Error("nothing to record"); });
    return NextResponse.json({ ok: true, shipmentId: sh.id, status: sh.status });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 400 }); }
}
