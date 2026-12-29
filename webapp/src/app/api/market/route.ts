import { NextResponse } from "next/server";
import { transact } from "@/lib/store";
import { checkMarket, decideNote } from "@/lib/market/check";

export const dynamic = "force-dynamic";
const ACTS = ["take", "keep", "off", "on"] as const;

/** Buttons on Market watch: decide on a note, or check the sea routes now. */
export async function POST(req: Request) {
  const { id, act } = (await req.json().catch(() => ({}))) as { id?: string; act?: string };
  if (act === "check") { const r = await checkMarket("owner"); return NextResponse.json({ ok: !r.error, ...r, note: r.error ? `Not checked: ${r.error}` : r.same + r.found ? `${r.same} still true, ${r.found} with news` : "Nothing to check now" }); }
  const a = ACTS.find((x) => x === act); if (!a || typeof id !== "string") return NextResponse.json({ error: "act must be check, take, keep, off or on" }, { status: 400 });
  try { transact((s) => decideNote(s, id, a)); return NextResponse.json({ ok: true }); } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 400 }); }
}
