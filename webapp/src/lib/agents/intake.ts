/** One door for every inbound buyer message (pasted by the owner or received from WhatsApp): guards, rule reading, optional model reading, inquiry record, audit. */
import type { Store, Inquiry } from "../types";
import { parseRfq } from "./rfq";
import { extractRfq } from "../ai/extract";
import { buyerHistory } from "../ai/kg";
import { trustScore, type SourceInfo } from "../ai/guard";
import { audit, uid } from "../store";
import { emit } from "./bus";
import { phoneBuyerId } from "../contacts";
import { rebuildBuyers } from "./customer";
import { clarityOf, questionsEnFor, type MessageRead } from "../leads/read";
import { readOpener } from "../leads/openers";
import { WORDS } from "./rfq";

export async function intakeMessage(s: Store, text: string, channel: SourceInfo["channel"], from?: string, messageId?: string, phone?: { hash: string; enc: string }, read?: MessageRead, at?: string): Promise<Inquiry> {
  const h = buyerHistory(s, parseRfq(text).buyerName);
  const byPhone = phone ? s.buyers?.[phoneBuyerId(phone.hash)] : undefined;           // a number we have seen before is a known buyer, whatever name they sign with
  if (byPhone) { h.known = true; h.orders = Math.max(h.orders, byPhone.counts.orders); }
  const src: SourceInfo = { channel, knownBuyer: h.known, priorOrders: h.orders, fieldsConsistentWithHistory: h.known ? 0.85 : 0.5 };
  const op = readOpener(text, s.settings.openers);                       // a pre-filled ad or form opener: read only what the buyer added, then apply the ad's product
  const r = await extractRfq(op.rest || text, s.products, src);
  let fromOpener = false;
  // a BBQ buyer who names shisha next to BBQ ("why does shisha charcoal have 2% ash and BBQ 8%?") is comparing, not asking for shisha
  const prev = byPhone ? byPhone.timeline.filter((x) => x.type === "inquiry" && x.ref).map((x) => s.inquiries.find((i) => i.id === x.ref)).filter((i): i is Inquiry => !!i) : [];
  const bbqBuyer = prev.some((i) => i.parsed.bbqUnspecified || ["bbq-coconut", "hardwood", "sawdust"].includes(i.parsed.category ?? "")) && !prev.some((i) => i.parsed.category === "coconut" && !i.opener?.productFromOpener);
  // and "yes, coconut" or "premium quality" from that buyer, with no shisha word, means coconut BBQ
  const shishaWord = WORDS.shisha.test(text);
  if (bbqBuyer && (!shishaWord || WORDS.bbq.test(text)) && (r.rfq.category === "coconut" || r.rfq.otherCategories?.includes("coconut"))) {
    const keep = [r.rfq.category, ...(r.rfq.otherCategories ?? [])].filter((c): c is NonNullable<typeof c> => !!c && c !== "coconut");
    if ((WORDS.coconut.test(text) || !shishaWord) && !keep.includes("bbq-coconut")) keep.unshift("bbq-coconut");
    r.rfq.category = keep[0] ?? null; r.rfq.otherCategories = keep.length > 1 ? keep.slice(1) : undefined;
    if (r.rfq.productId?.startsWith("coco-")) r.rfq.productId = null;
    r.rfq.warnings.push(shishaWord ? "Shisha charcoal named as a comparison by a BBQ buyer; not counted as interest in shisha." : "Coconut from a buyer who has only discussed BBQ: read as coconut BBQ.");
  }
  if (op.opener && !r.rfq.category) {
    if (op.opener.product) { r.rfq.category = op.opener.product; fromOpener = true; r.rfq.missing = r.rfq.missing.filter((m) => m !== "product"); r.rfq.warnings.push(`Product from the opener (${op.opener.label}); confirm the grade.`); }
    else if (op.opener.bbq) { r.rfq.bbqUnspecified = true; r.rfq.warnings.push("BBQ charcoal ad: ask whether coconut shell, hardwood lump or sawdust briquette."); }
  }
  const t = trustScore(src);
  const inq: Inquiry = { id: uid("RFQ"), raw: text, createdAt: at ?? new Date().toISOString(), parsed: r.rfq, status: "new", source: { channel, from, messageId, ...(phone ? { phoneHash: phone.hash, phoneEnc: phone.enc } : {}) },
    ai: { usedModel: r.usedModel, filledByModel: r.filledByModel, conflicts: r.conflicts, flags: r.ownerFlags, trust: t.trust, trusted: t.usable },
    ...(op.opener ? { opener: { id: op.opener.id, label: op.opener.label, source: op.opener.source, ...(fromOpener ? { productFromOpener: true } : {}) } } : {}) };
  const c = clarityOf(r.rfq);
  if (read?.usedModel) inq.read = { lang: read.lang, english: read.english, byModel: true };
  if (c.needed || read?.kind === "unclear") inq.clarify = { needed: true, missing: c.missing.length ? c.missing : ["what the buyer wants"], questions: read?.questions ?? [], questionsEn: read?.questionsEn ?? questionsEnFor(c.missing), lang: read?.lang };
  if (!s.buyers || !Object.keys(s.buyers).length) rebuildBuyers(s);       // profiles from order history exist before the first new inquiry adds its buyer
  s.inquiries.unshift(inq);
  audit(s, "RFQ agent", "inquiry.parsed", `${inq.id} via ${channel}${from ? " " + from : ""}${op.opener ? ` (opener: ${op.opener.label})` : ""}: ${r.rfq.category ?? "?"}, ${r.rfq.qtyT ?? "?"} t, ${r.rfq.country ?? "?"}; missing: ${r.rfq.missing.join(", ") || "none"}; trust ${t.trust}${r.usedModel ? "; model filled " + (r.filledByModel.join(", ") || "nothing") : ""}`);
  for (const f of r.ownerFlags) audit(s, "RFQ agent", "ai.flag", `${inq.id}: ${f}`);
  if (inq.clarify) audit(s, "RFQ agent", "inquiry.needs_clarification", `${inq.id}: missing ${inq.clarify.missing.join(", ")}; no quote until the buyer or the owner fills it in`);
  emit(s, "inquiry.received", "RFQ agent", { inquiryId: inq.id });
  return inq;
}

/** The owner fills in what a vague inquiry left out (the correct-product button, or the form on the inquiry page). The label stays until product and quantity are known. */
export function clarifyInquiry(s: Store, id: string, fix: { category?: Inquiry["parsed"]["category"]; qtyT?: number | null; container?: "20ft" | "40ft" | null }, by = "owner") {
  const inq = s.inquiries.find((i) => i.id === id); if (!inq) return null;
  const p = inq.parsed, changed: string[] = [];
  if (fix.category && fix.category !== p.category) { p.category = fix.category; if (p.productId && !s.products.some((x) => x.id === p.productId && x.category === fix.category)) p.productId = null; changed.push(`product ${fix.category}`); }
  if (fix.qtyT !== undefined && fix.qtyT !== null && fix.qtyT > 0 && fix.qtyT <= 5000 && fix.qtyT !== p.qtyT) { p.qtyT = fix.qtyT; changed.push(`quantity ${fix.qtyT} t`); }
  if (fix.container && fix.container !== p.container) { p.container = fix.container; changed.push(`container ${fix.container}`); }
  p.missing = p.missing.filter((k) => !(k === "product" && p.category) && !(k === "quantity" && p.qtyT !== null));
  const c = clarityOf(p);
  if (inq.clarify) inq.clarify = c.needed ? { ...inq.clarify, missing: c.missing } : { ...inq.clarify, needed: false, missing: [], fixedBy: by };
  if (changed.length) audit(s, by, "inquiry.clarified", `${inq.id}: ${changed.join(", ")}${c.needed ? `; still missing ${c.missing.join(", ")}` : "; ready to quote"}`);
  return inq;
}
