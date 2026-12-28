import fs from "node:fs";
import { load } from "@/lib/store";
import { dayFor, localDate } from "@/lib/content/day";
import { capcutPack } from "@/lib/content/capcut";
import { mediaPath } from "@/lib/content/media";
import { PLATFORMS, type PlatformId } from "@/lib/agents/content";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The CapCut pack for one platform of the day's final edit: clean shots, music, captions (.srt), end card, logo, the agents' cut and a README. */
export async function GET(req: Request) {
  const u = new URL(req.url), date = u.searchParams.get("date") ?? localDate(), pl = u.searchParams.get("platform") ?? undefined, s = load(), d = dayFor(s, date, Number(u.searchParams.get("slot")) || 1);
  if (!d?.chosen) return new Response("There is no final edit for that day yet", { status: 409 });
  if (pl && !PLATFORMS.some((p) => p.id === pl)) return new Response("unknown platform", { status: 400 });
  try {
    const pack = await capcutPack(s, d, pl as PlatformId | undefined), data = fs.readFileSync(mediaPath(pack.file));
    return new Response(new Uint8Array(data), { headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${pack.name}"`, "Content-Length": String(data.length) } });
  } catch (e) { return new Response((e as Error).message, { status: 400 }); }
}
