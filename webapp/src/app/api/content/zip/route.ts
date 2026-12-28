import { load } from "@/lib/store";
import { dayFor, dayZip, localDate } from "@/lib/content/day";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The approved day as one ZIP: every platform's file and captions, plus a README. Only after the owner approved it. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams, date = q.get("date") ?? localDate(), s = load(), d = dayFor(s, date, Number(q.get("slot")) || 1);
  if (!d || !["approved", "done"].includes(d.status)) return new Response("Approve the day's content first", { status: 409 });
  const z = dayZip(s, d);
  return new Response(new Uint8Array(z), { headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="KrakaCoal_content_${d.date}${d.slot ? `_${d.slot}` : ""}.zip"`, "Content-Length": String(z.length) } });
}
