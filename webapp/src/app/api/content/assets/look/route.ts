import { NextResponse } from "next/server";
import { load } from "@/lib/store";
import { see } from "@/lib/content/sight";
import { mediaEndpoint } from "@/lib/ai/media";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** The picture expert looks at these files (again). One file is waited for; more are looked at in the background. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { ids?: unknown }, ids = (Array.isArray(b.ids) ? b.ids : []).map(String).filter((id) => load().contentAssets?.some((a) => a.id === id)).slice(0, 200); if (!ids.length) return NextResponse.json({ error: "Which file?" }, { status: 400 });
  if (!mediaEndpoint("vision")) return NextResponse.json({ error: "No model that reads pictures is on. Your labels count." }, { status: 400 });
  if (ids.length > 4) { void see({ ids, again: true }); return NextResponse.json({ ok: true, message: "The picture expert is looking at them now." }); }
  const r = await see({ ids, again: true }); return r.seen ? NextResponse.json({ ok: true }) : NextResponse.json({ error: r.skipped ? `It did not work now: ${r.skipped}` : "The picture expert gave no clear answer. Try again later." }, { status: 502 });
}
