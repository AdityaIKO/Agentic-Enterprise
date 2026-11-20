import { NextResponse } from "next/server";
import { load, save } from "@/lib/store";
import { updateAsset } from "@/lib/content/library";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Change tags (product line, shot type, note, rights) or archive an asset. Files are never deleted from here. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const body = (await req.json().catch(() => ({}))) as Record<string, unknown>; const s = load();
  try { const a = updateAsset(s, id, body); save(s); return NextResponse.json({ asset: a }); } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 400 }); }
}
