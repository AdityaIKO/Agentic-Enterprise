import { NextResponse } from "next/server";
import { transact } from "@/lib/store";
import { importAds } from "@/lib/agents/ads";

export const dynamic = "force-dynamic";

/** An Ads Manager or Google Ads CSV export, sent as text. Stored in the app's private data folder only. */
export async function POST(req: Request) {
  const b = (await req.json()) as { text?: string; name?: string };
  if (!b.text || b.text.length < 20) return NextResponse.json({ error: "The file is empty." }, { status: 400 });
  if (b.text.length > 8_000_000) return NextResponse.json({ error: "The file is over 8 MB. Export a shorter period." }, { status: 400 });
  const r = transact((s) => importAds(s, b.text!, b.name ?? "report.csv"));
  if (!r.added) return NextResponse.json({ error: r.warnings.join(" ") }, { status: 400 });
  return NextResponse.json({ ok: true, ...r });
}
