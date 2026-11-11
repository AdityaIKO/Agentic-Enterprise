/** One door for every inbound buyer message (pasted by the owner or received from WhatsApp): guards, rule reading, optional model reading, inquiry record, audit. */
import type { Store, Inquiry } from "../types";
import { parseRfq } from "./rfq";
import { extractRfq } from "../ai/extract";
import { buyerHistory } from "../ai/kg";
import { trustScore, type SourceInfo } from "../ai/guard";
import { audit, uid } from "../store";
import { emit } from "./bus";

export async function intakeMessage(s: Store, text: string, channel: SourceInfo["channel"], from?: string, messageId?: string): Promise<Inquiry> {
  const h = buyerHistory(s, parseRfq(text).buyerName);
  const src: SourceInfo = { channel, knownBuyer: h.known, priorOrders: h.orders, fieldsConsistentWithHistory: h.known ? 0.85 : 0.5 };
  const r = await extractRfq(text, s.products, src);
  const t = trustScore(src);
  const inq: Inquiry = { id: uid("RFQ"), raw: text, createdAt: new Date().toISOString(), parsed: r.rfq, status: "new", source: { channel, from, messageId },
    ai: { usedModel: r.usedModel, filledByModel: r.filledByModel, conflicts: r.conflicts, flags: r.ownerFlags, trust: t.trust, trusted: t.usable } };
  s.inquiries.unshift(inq);
  audit(s, "RFQ agent", "inquiry.parsed", `${inq.id} via ${channel}${from ? " " + from : ""}: ${r.rfq.category ?? "?"}, ${r.rfq.qtyT ?? "?"} t, ${r.rfq.country ?? "?"}; missing: ${r.rfq.missing.join(", ") || "none"}; trust ${t.trust}${r.usedModel ? "; model filled " + (r.filledByModel.join(", ") || "nothing") : ""}`);
  for (const f of r.ownerFlags) audit(s, "RFQ agent", "ai.flag", `${inq.id}: ${f}`);
  emit(s, "inquiry.received", "RFQ agent", { inquiryId: inq.id });
  return inq;
}
