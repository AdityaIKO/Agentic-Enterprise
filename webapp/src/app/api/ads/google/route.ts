import { NextResponse } from "next/server";
import { keyFits, takeGoogle } from "@/lib/ads/google";
import { clientKey, limited } from "@/lib/office/limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const MAX = 6_000_000;

/** The Google Ads script delivers here, from Google's servers. No login: the key in the header is the proof, and only ad results are taken in. */
export async function POST(req: Request) {
  if (!keyFits(req.headers.get("authorization"))) { const l = limited(`ads-key:${clientKey(req)}`, 20); return NextResponse.json({ error: "Unknown key." }, { status: l.ok ? 401 : 429 }); }
  if (Number(req.headers.get("content-length") ?? 0) > MAX) return NextResponse.json({ error: "Too much at once." }, { status: 413 });
  const text = await req.text(); if (text.length > MAX) return NextResponse.json({ error: "Too much at once." }, { status: 413 });
  let x: unknown; try { x = JSON.parse(text); } catch { return NextResponse.json({ error: "Not readable." }, { status: 400 }); }
  const r = takeGoogle(x); return r.ok ? NextResponse.json(r) : NextResponse.json({ error: "This is not a message of the KCMAS script." }, { status: 400 });
}
