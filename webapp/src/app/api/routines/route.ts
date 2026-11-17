import { NextResponse } from "next/server";
import { load } from "@/lib/store";
import { ROUTINES, routineConfig } from "@/lib/routines";
import { runAllNow, startDemo, schedulerState } from "@/lib/scheduler";
import { limited, clientKey } from "@/lib/office/limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() { const s = load(); return NextResponse.json({ routines: ROUTINES, config: routineConfig(s), lastRun: s.routineRuns ?? {}, scheduler: schedulerState() }); }

/** Owner-triggered, for demos. mode "now": run all four routines once. mode "demo": the compressed demo clock, one marked demo run of each within about half a minute.
 *  Routines only read, raise notices or file proposals; nothing is approved or sent from here. */
export async function POST(req: Request) {
  const lim = limited(`routines:${clientKey(req)}`, 6); if (!lim.ok) return NextResponse.json({ error: `Too many requests. Try again in ${Math.ceil(lim.retryInMs / 1000)} s.` }, { status: 429 });
  const { mode } = (await req.json().catch(() => ({}))) as { mode?: string };
  if (mode === "demo") { const d = startDemo(); return NextResponse.json(d.started ? { ok: true, message: `Demo clock started: one demo run of each routine within about ${d.seconds} seconds.` } : { ok: false, message: "A demo clock is already running." }); }
  if (mode === "now") { const rows = runAllNow(); return NextResponse.json({ ok: rows.every((r) => r.ok), results: rows.map((r) => ({ id: r.id, ok: r.ok, summary: r.result?.summary ?? r.error, proposals: r.result?.proposals ?? 0 })) }); }
  return NextResponse.json({ error: 'mode must be "now" or "demo"' }, { status: 400 });
}
