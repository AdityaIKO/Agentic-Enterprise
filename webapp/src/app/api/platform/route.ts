import { NextResponse } from "next/server";
import { load, transact } from "@/lib/store";
import { snapshotScores } from "@/lib/platform/history";
import { weeklyReport, saveReport } from "@/lib/platform/report";

export const dynamic = "force-dynamic";

/** Owner buttons on the Evaluation page: save today's scorecards now, or build the weekly report now. */
export async function POST(req: Request) {
  const { run } = (await req.json().catch(() => ({}))) as { run?: string };
  if (run === "snapshot") { const snap = transact((s) => snapshotScores(s)); return NextResponse.json({ ok: true, date: snap.date }); }
  if (run === "report") { const rep = await weeklyReport(load()); transact((s) => saveReport(s, rep)); return NextResponse.json({ ok: true, week: rep.week, byModel: rep.byModel }); }
  return NextResponse.json({ error: "run must be snapshot or report" }, { status: 400 });
}
