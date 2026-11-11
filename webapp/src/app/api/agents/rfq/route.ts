import { NextResponse } from "next/server";
import { load, save, uid, audit } from "@/lib/store";
import { parseRfq } from "@/lib/agents/rfq";
import { extractRfq } from "@/lib/ai/extract";
import { buyerHistory } from "@/lib/ai/kg";
import { trustScore } from "@/lib/ai/guard";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const { text, channel } = (await req.json()) as { text?: string; channel?: "email" | "whatsapp" | "web-form" };
  if (!text || text.trim().length < 10) return NextResponse.json({ error: "Paste the buyer's message (at least a sentence)." }, { status: 400 });
  const s = load();
  const h = buyerHistory(s, parseRfq(text).buyerName);                       // knowledge graph: what do we already know about this buyer?
  const src = { channel: (channel ?? "unknown") as "email" | "whatsapp" | "web-form" | "unknown", knownBuyer: h.known, priorOrders: h.orders, fieldsConsistentWithHistory: h.known ? 0.85 : 0.5 };
  const r = await extractRfq(text, s.products, src);                          // rules always; model only if admitted; guards on both sides
  const parsed = r.rfq;
  const t = trustScore(src);
  const inq = { id: uid("RFQ"), raw: text, createdAt: new Date().toISOString(), parsed, status: "new" as const, ai: { usedModel: r.usedModel, filledByModel: r.filledByModel, conflicts: r.conflicts, flags: r.ownerFlags, trust: t.trust, trusted: t.usable } };
  s.inquiries.unshift(inq);
  audit(s, "RFQ agent", "inquiry.parsed", `${inq.id}: ${parsed.category ?? "?"}, ${parsed.qtyT ?? "?"} t, ${parsed.country ?? "?"}; missing: ${parsed.missing.join(", ") || "none"}; trust ${t.trust}${r.usedModel ? "; model filled " + (r.filledByModel.join(", ") || "nothing") : ""}`);
  for (const f of r.ownerFlags) audit(s, "RFQ agent", "ai.flag", `${inq.id}: ${f}`);
  save(s);
  return NextResponse.json({ id: inq.id });
}
