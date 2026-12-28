import { load } from "@/lib/store";
import { dayFor, dayZip, handList, handZip, localDate } from "@/lib/content/day";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const file = (z: Buffer, name: string) => new Response(new Uint8Array(z), { headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${name}"`, "Content-Length": String(z.length) } });

/** The approved day as one ZIP: every platform's file and captions, plus a README. Only after it is approved. hand=1: only what the owner posts himself. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams, date = q.get("date") ?? localDate(), s = load(); if (q.get("hand")) { const l = handList(s).filter((x) => !x.done); if (!l.length) return new Response("Nothing for you to post", { status: 409 }); return file(handZip(s, l), `KrakaCoal_to_post_${localDate()}.zip`); }
  const d = dayFor(s, date, Number(q.get("slot")) || 1);
  if (!d || !["approved", "done"].includes(d.status)) return new Response("Approve the day's content first", { status: 409 });
  const z = dayZip(s, d);
  return file(z, `KrakaCoal_content_${d.date}${d.slot ? `_${d.slot}` : ""}.zip`);
}
