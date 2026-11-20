import { NextResponse } from "next/server";
import { emit } from "@/lib/agents/bus";
import { transactAsync, uid, audit } from "@/lib/store";
import { logFreightText } from "@/lib/agents/freight";

export const dynamic = "force-dynamic";

/** Paste a forwarder message; quotes are read (rules, then model for gaps) and stored with today's date. */
export async function POST(req: Request) {
  const { text } = (await req.json().catch(() => ({}))) as { text?: string };
  if (!text || text.trim().length < 8) return NextResponse.json({ error: "Paste the forwarder's quote (for example: Hamburg 40ft USD 3,450 valid until 30 Nov)." }, { status: 400 });
  const today = new Date().toISOString().slice(0, 10);
  const r = await transactAsync(async (s) => {
    const x = await logFreightText(s, text, today, uid);
    if (x.added.length) emit(s, "freight.rate_added", "Logistics agent", { n: x.added.length });
    audit(s, "Logistics agent", "freight.added", `${x.added.length} quote(s): ${x.byRules} by rules, ${x.byModel} by model${x.repeated ? `, ${x.repeated} already stored` : ""}${x.unread.length ? `, ${x.unread.length} line(s) not understood` : ""}`);
    return x;
  });
  return NextResponse.json({ added: r.added.length, byRules: r.byRules, byModel: r.byModel, repeated: r.repeated, unread: r.unread });
}
