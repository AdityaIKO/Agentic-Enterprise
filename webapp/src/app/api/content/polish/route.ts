import { NextResponse } from "next/server";
import { localDate } from "@/lib/content/day";
import { acceptPolished } from "@/lib/content/capcut";
import { dayId } from "@/lib/content/plan";
import { PLATFORMS, type PlatformId } from "@/lib/agents/content";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The owner's CapCut export for one platform. It is measured and checked; if it passes it replaces the agents' cut before the owner's OK. */
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null); if (!form) return NextResponse.json({ error: "Send the file as a form upload" }, { status: 400 });
  const f = form.get("file"); if (!f || typeof f === "string") return NextResponse.json({ error: "No file" }, { status: 400 });
  if (f.size > 300 * 1024 * 1024) return NextResponse.json({ error: "The file is over 300 MB; export at a lower bitrate." }, { status: 400 });
  const date = String(form.get("date") ?? localDate()), pl = String(form.get("platform") ?? "");
  const platform = PLATFORMS.some((p) => p.id === pl) ? (pl as PlatformId) : undefined;
  const r = await acceptPolished(dayId(date, Number(form.get("slot")) || 1), platform, Buffer.from(await f.arrayBuffer()), f.name, "owner");
  return NextResponse.json(r.ok ? { ok: true, notes: r.notes, measured: r.measured } : { ok: false, error: r.fails.join("; ") }, { status: r.ok ? 200 : 400 });
}
