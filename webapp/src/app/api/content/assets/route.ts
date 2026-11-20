import { NextResponse } from "next/server";
import { load, transact } from "@/lib/store";
import { prepare, commit } from "@/lib/content/library";
import type { LineId } from "@/lib/content/lines";
import type { ShotType } from "@/lib/content/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() { return NextResponse.json({ assets: (load().contentAssets ?? []).filter((a) => !a.archived) }); }

/** Upload one or more photos, clips or music tracks with their tags. Exact duplicates are refused. */
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null); if (!form) return NextResponse.json({ error: "Send the files as a form upload" }, { status: 400 });
  const files = form.getAll("file").filter((f): f is File => typeof f !== "string"); if (!files.length) return NextResponse.json({ error: "No file" }, { status: 400 });
  const out = [];
  for (const f of files) {
    const prep = await prepare(load().contentAssets ?? [], { name: f.name, data: Buffer.from(await f.arrayBuffer()), line: String(form.get("line") ?? "") as LineId, shot: String(form.get("shot") ?? "") as ShotType, note: String(form.get("note") ?? ""), rights: form.get("rights") === "yes" });
    const r = prep.ok ? transact((s) => commit(s, prep.asset)) : prep;
    out.push({ name: f.name, ...r });
  }
  return NextResponse.json({ results: out.map((r) => (r.ok ? { name: r.name, ok: true, id: r.asset.id, level: r.asset.quality.level, flags: r.asset.quality.flags } : { name: r.name, ok: false, error: r.error })) });
}
