import { NextResponse } from "next/server";
import { transact } from "@/lib/store";
import { binAssets, eraseAssets, restoreAssets } from "@/lib/content/library";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const ACTS = { delete: binAssets, restore: restoreAssets, erase: eraseAssets } as const;

/** The bin of the library: delete (kept for 30 days), restore, or erase for good what is already in the bin. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { act?: string; ids?: unknown }, run = b.act && Object.hasOwn(ACTS, b.act) ? ACTS[b.act as keyof typeof ACTS] : undefined;
  if (!run || !Array.isArray(b.ids) || !b.ids.length || b.ids.length > 500) return NextResponse.json({ error: "Say what to do (delete, restore or erase) and with which files" }, { status: 400 });
  const r = transact((s) => run(s, (b.ids as unknown[]).map(String))); if (!r.done.length && r.refused.length) return NextResponse.json({ error: r.refused.join(" ") }, { status: 409 });
  return NextResponse.json({ ok: true, ...r });
}
