import { NextResponse } from "next/server";
import { load, transact } from "@/lib/store";
import { parseTrack, track, untrack, position, parseWatch, watchVessel } from "@/lib/agents/vessel";
import { vesselFromBl } from "@/lib/agents/blcheck";
import { aisKey, aisStatus, startAis } from "@/lib/ops/ais";

export const dynamic = "force-dynamic";

/** Tracked vessels with their last position and rough ETA, and the AIS feed state. The key is never returned. */
export async function GET() {
  const s = load(), a = aisStatus();
  const vessels = Object.values(s.vessels ?? {}).map((v) => {
    const o = s.orders.find((x) => x.id === v.orderId), sh = s.shipments.find((x) => x.id === v.shipmentId);
    const p = v.watch ? position(v, { destination: v.dest ?? v.info?.destination ?? "", country: "" }, { carrier: "" }) : o && sh ? position(v, o, sh) : null;
    return { orderId: v.orderId || null, watch: !!v.watch, dest: v.dest, vessel: v.vessel, mmsi: v.mmsi, imo: v.imo, phase: v.phase, last: v.last, passed: v.passed, position: p };
  });
  return NextResponse.json({ feed: { state: a.state, since: a.since, messages: a.messages, error: a.error, keySet: !!aisKey() }, vessels });
}

/** Link an order's shipment to its vessel: { line: "SO-2402 MV Baltic Star 563012345 BL-123" }; watch any ship by number: { line: "563012345 MV Baltic Star to Mersin" };
 *  stop: { untrack: "SO-2402" } or { untrack: "563012345" }. */
export async function POST(req: Request) {
  const b = (await req.json()) as { line?: string; untrack?: string; bl?: string };
  if (b.bl) {                                               // a B/L with no order here: read the vessel from it and watch that ship
    const r = vesselFromBl(String(b.bl).slice(0, 20000)); if (!r.vessel && !r.imo) return NextResponse.json({ error: "No vessel name or IMO found in the B/L text. Check the 'Vessel' line, or type the vessel name instead." }, { status: 400 });
    const v = transact((s) => watchVessel(s, r)); if (aisKey()) startAis();
    return NextResponse.json({ ok: true, watch: true, read: r, vessel: v.vessel, mmsi: v.mmsi, seeking: !v.mmsi, feed: aisKey() ? "on" : "off" });
  }
  if (b.untrack) return NextResponse.json({ ok: transact((s) => untrack(s, b.untrack!)) });
  if (!/^\s*so-\d+/i.test(b.line ?? "")) {                  // a vessel number alone: watch it, no order
    const w = parseWatch(b.line ?? ""); if ("error" in w) return NextResponse.json({ error: w.error }, { status: 400 });
    const v = transact((s) => watchVessel(s, w)); if (aisKey()) startAis();
    return NextResponse.json({ ok: true, watch: true, vessel: v.vessel, mmsi: v.mmsi, seeking: !v.mmsi, feed: aisKey() ? "on" : "off" });
  }
  const a = parseTrack(b.line ?? ""); if ("error" in a) return NextResponse.json({ error: a.error }, { status: 400 });
  try { const v = transact((s) => track(s, a)); if (aisKey()) startAis(); return NextResponse.json({ ok: true, vessel: v.vessel, mmsi: v.mmsi, feed: aisKey() ? "on" : "off" }); }
  catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 400 }); }
}
