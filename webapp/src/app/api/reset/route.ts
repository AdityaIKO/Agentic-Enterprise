import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { load, reset } from "@/lib/store";
import { DATA_DIR } from "@/lib/content/media";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Starts over, empty or with the example data. The caller must say so in words, and a copy of the current data is written first; if that fails, nothing is erased. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { confirm?: string; examples?: boolean };
  if (b.confirm !== "erase") return NextResponse.json({ error: 'Type "erase" to confirm. Nothing was changed.' }, { status: 400 });
  const dir = path.join(DATA_DIR, "backups"), name = `before-reset-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.json`;
  try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, name), JSON.stringify(load())); } catch (e) { return NextResponse.json({ error: `Nothing was erased: the copy could not be saved (${(e as Error).message.slice(0, 120)})` }, { status: 500 }); }
  reset(b.examples === true); return NextResponse.json({ ok: true, backup: name });
}
