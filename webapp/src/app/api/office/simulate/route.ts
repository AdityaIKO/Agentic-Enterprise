import { NextResponse } from "next/server";
import { load, save } from "@/lib/store";
import { simulateInquiry } from "@/lib/office/ask";
import { limited, clientKey } from "@/lib/office/limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Posts one built-in SAMPLE inquiry to the normal RFQ intake (the demo path when no WhatsApp is connected). Marked as a sample; rate-limited. */
export async function POST(req: Request) {
  const lim = limited(`simulate:${clientKey(req)}`, 6); if (!lim.ok) return NextResponse.json({ error: `Too many requests. Try again in ${Math.ceil(lim.retryInMs / 1000)} s.` }, { status: 429 });
  const s = load(), r = await simulateInquiry(s);
  save(s);
  return NextResponse.json(r);
}
