/** The owner's sales playbook: how to answer buyers, learned from his corrections on real conversations (Turkey 2399, 8639, 7525 and others).
 *  Three parts, all rules in code, no prices:
 *   1. STYLE and SPECS: how replies are written and the catalogue facts a draft may state (ash, burn time, loads). Given to the writer model.
 *   2. situationsFor: what the buyer's latest message is about (a low-ball claim, a sample request, an ash question...) and how the owner handles it.
 *      Shown on the Leads bot card and given to the writer model with the draft request.
 *   3. checkDraft: a suggested or owner-written reply checked against the rules. "block" problems hold a model draft back; "warn" ones are shown.
 *  Prices, floors, freight and the sample fee are business figures: they never go in git. They live in data/playbook/facts.json on the owner's machine
 *  (see facts.example.json) and are used only to check drafts, for example a price under the floor. The model never sees a floor. */
import fs from "node:fs";
import path from "node:path";
import type { BuyerProfile, Inquiry } from "../types";

export const STYLE = [
  "WhatsApp style: a few short paragraphs, short direct human sentences, no filler. No em dashes.",
  "Write in the buyer's language. The owner reads the English meaning.",
  "Ask one or two questions per message, no more.",
  "A follow-up sent right after your previous message has no greeting.",
  "Do not assume what the buyer has not said: shape, size, grade, packing (10 kg master box only, or with 1 kg inner boxes) and the delivery port must be asked. Shape and size questions are about the order, not the sample.",
  "Do not ask what is obvious from the conversation.",
  "Do not quote a figure the buyer did not ask for.",
  "Close toward the deal simply (\"Will you proceed with the order?\"). A calculation comes before any proforma invoice.",
  "Do not judge the buyer's budget; ask smoothly whether the price fits.",
  "Quote FOB (Tanjung Emas Port, Semarang) when freight is uncertain. A CIF figure is an estimate: show FOB + freight = CIF and say when the freight figure is from. Never mention marine insurance.",
  "Do not say freight is very high or that it affects all suppliers; say our competitive price helps offset freight.",
  "Quality: use the catalogue ash and burn figures, add that results can vary slightly between batches, never promise a result. Report tests exactly as done (\"one cube\", not \"all cubes\").",
  "Never name partners or customers. Do not accuse another supplier of anything unproven.",
  "Answer what the buyer needs, not only his words: read trade shorthand and typos (6 gen = altıgen = hexagon).",
  "When we cannot make what he asks, say so in one line and name what we do make in that form. Do not offer to check with the factory or explain production.",
  "Do not end with offers or prompts such as \"shall I send photos and specifications?\" or \"which one interests you?\". Answer and stop.",
  "A buyer back after weeks with only a greeting: welcome him back and ask whether he needs help or has decided to order. Do not repeat earlier quantities, prices or arguments.",
  "Raw material: say the main raw material plainly (coconut shell charcoal, not mixed with wood). Never say 100% or pure and never describe the binder; if asked, every pressed briquette holds a little natural binder.",
];

/** Catalogue facts a draft may state. No prices. */
export const SPECS = [
  "Coconut shell shisha charcoal, same shell for all grades; the difference is ash. Platinum: ash 1.8-2% (has reached under 1.7%), burn 3 hours, for top shisha venues. Premium: ash 2.1-2.4% (mostly 2.1-2.2%), burn 2.5 hours, the most-ordered grade. Medium: ash 2.5-3%, burn 2 hours, economy grade.",
  "Shisha shapes: cubes 25-28 mm and other shapes (hexagon, Hexa Flower). Packing: 10 kg full-colour printed master box, optionally with 1 kg inner boxes (other inner sizes possible).",
  "Coconut shell BBQ briquette: main raw material coconut shell charcoal, not mixed with wood. Shape: long hexagonal briquette with ridged sides and a hole in the middle. 10 kg master box, ash 6-10%, burn 4-6 hours, little to no odor. Do not call it low ash.",
  "Hardwood lump: Halaban, Tamarind, Standard Mixed, natural lump only (cannot be pressed into shapes), 5-15 cm pieces, bags of 10, 15, 20 or 30 kg.",
  "Sawdust briquette: hexagonal with a hole in the middle; grades AB, BC, CD by length and finish.",
  "The hexagonal briquette with a hole (6 gen, altıgen) comes in two products only: coconut shell BBQ briquette and sawdust briquette.",
  "40ft container: shisha about 27 t with master box only, about 26 t with 1 kg inner boxes; coconut BBQ and sawdust about 27 t; hardwood about 21 t. One product per container; only hardwood types can be mixed.",
  "Loading port: Tanjung Emas, Semarang, Java. Company: PT Kraka Coal Indonesia, production in Central Java.",
  "Samples: DHL and FedEx do not fly charcoal (dangerous goods). Samples go by hand with someone we know to Istanbul or Dubai, about one week. Samples are free; the buyer pays the carrying cost.",
];

export type Situation = "lowball" | "price_objection" | "landed" | "quality" | "sample" | "trust" | "all_products" | "missing_details" | "will_reply" | "silent";
export const PLAYS: Record<Situation, { title: string; how: string[] }> = {
  lowball: { title: "Claims a lower price elsewhere", how: ["Thank him, then ask for the product's origin, ash, burn time, shape and size, and a photo or spec sheet, so you compare the same quality.", "Do not accuse his supplier of anything unproven (for example mixing wood).", "If you answer on price, base it on market facts, and do not add a sample offer to that message.", "Keep any discount back until he gives a realistic target or confirms a grade."] },
  price_objection: { title: "Says the price is high", how: ["Ask his target FOB price per ton and which grade.", "Offer a concession only in exchange for a step (a target, a confirmed grade), never on its own."] },
  landed: { title: "Asks for a delivered price, or what FOB changes", how: ["Explain FOB: the product price stays fixed; freight is separate and changes every week or two.", "If you give CIF, show FOB + freight = CIF and the date of the freight figure. Do not mention insurance."] },
  quality: { title: "Asks about quality (ash, burn time, grades, ash colour)", how: ["Answer with the catalogue figures per grade and add that results vary slightly between batches.", "Report tests exactly as done (one cube in the drop test, not all cubes). Do not repeat prices if he asked only about quality."] },
  sample: { title: "Wants a sample", how: ["DHL and FedEx do not fly charcoal. Offer hand carry with someone you know to Istanbul or Dubai, about one week.", "Samples are free; state the carrying cost and that he pays it.", "Ask for his address, phone and company name only after he agrees."] },
  trust: { title: "Checks who you are", how: ["Say you are PT Kraka Coal Indonesia, a registered company in Central Java that supplies and exports charcoal. Offer photos or videos of the charcoal, the packing and the loading. Never say that you produce it or own a factory.", "Do not name partners or customers."] },
  all_products: { title: "Wants several products", how: ["Each product needs its own container; only hardwood types can be mixed. Tonnage differs per product.", "Ask which product to start with and which container size, then send the calculation."] },
  missing_details: { title: "Details for the quote are missing", how: ["Ask for what is missing for the order: shape, size, grade, packing (master box only or 1 kg inner boxes), delivery port. One or two questions per message."] },
  will_reply: { title: "Says he will get back to you", how: ["A short thank-you is enough. No new questions, no chasing for about two days."] },
  silent: { title: "Silent after your message", how: ["Follow up casually first, for example ask whether he already has a supplier in Indonesia, before asking about the order again.", "No greeting if you send it right after your last message."] },
};

/** What the buyer's latest message is about, with the owner's way of handling it. */
export function situationsFor(b: BuyerProfile, inqs: Inquiry[], now = Date.now()): Situation[] {
  const th = b.thread ?? [], last = th.at(-1), lastBuyer = [...th].reverse().find((m) => m.from === "buyer");
  if (last && last.from === "owner") return now - Date.parse(last.t) > 24 * 3600000 ? ["silent"] : [];
  const ids = new Set((b.signals ?? []).filter((g) => lastBuyer && g.t === lastBuyer.t).map((g) => g.id)), out: Situation[] = [];
  if (ids.has("lowball")) out.push("lowball"); else if (ids.has("too_expensive")) out.push("price_objection");
  for (const id of ["landed", "quality", "sample", "trust", "will_reply"] as const) if (ids.has(id)) out.push(id);
  const latest = inqs.at(-1);
  if (latest && (latest.parsed.otherCategories?.length ?? 0) >= 1) out.push("all_products");
  const text = th.filter((m) => m.from === "buyer").map((m) => m.text).join("\n");
  if (latest?.parsed.category === "coconut" && !ids.has("will_reply") && !(/\d{2}\s*(?:mm|milim)/i.test(text) && /platinum|premium|medium|platiunm|premiyum/i.test(text))) out.push("missing_details");
  return [...new Set(out)];
}

// ---- the owner's private figures (never in git)
export interface Facts { floors?: Record<string, { master?: number; inner?: number }>; discountReserveUsd?: number; sampleUsdPerKg?: number; freight?: { port: string; usd40ft: number; date: string }[] }
export function loadFacts(file = path.join(path.dirname(process.env.DATA_FILE || path.join(process.cwd(), "data", "store.json")), "playbook", "facts.json")): Facts {
  try { return JSON.parse(fs.readFileSync(file, "utf8")) as Facts; } catch { return {}; }
}

export interface DraftCheck { block: string[]; warn: string[]; fixed: string }
/** Dashes between words become commas; a range (4–6 hours) keeps its meaning as 4-6. */
export const noDashes = (t: string) => t.replace(/(\d)\s*[—–]\s*(?=\d)/g, "$1-").replace(/[ \t]*[—–][ \t]*/g, ", ");
/** Checks a reply against the playbook. fixed = the draft with em dashes replaced. */
export function checkDraft(draft: string, ctx: { buyerText: string; ownerText?: string; followUpRightAway?: boolean; facts?: Facts }): DraftCheck {
  const block: string[] = [], warn: string[] = [], d = draft, buyer = ctx.buyerText.toLowerCase();
  const fixed = noDashes(d);
  if (/insurance|sigorta|تأمين|asuransi/i.test(d)) block.push("mentions insurance (insurance is not priced; leave it out)");
  if (/carrier[- ]approved|approved by (?:the )?carriers?|kargo onayl/i.test(d)) block.push("calls hand carry carrier-approved");
  if (/\btravel+ers?\b|\byolcu\b|مسافر/i.test(d)) block.push("says traveler; write \"someone we know\" or \"a colleague\"");
  // an accusation needs both: someone else's product, and mixing or faking ("Standard Mixed" is our own product name, not an accusation)
  const OTHER = /supplier|seller|trader|their|they|tedarikçi|satıcı|firma(?:nın|lar)|onlar|aldığınız|o ürün|المورد|التاجر|منتجهم|pemasok|kefo/iu;
  const ACCUSE = /karıştır\p{L}*|katkı\p{L}*|mix(?:es|ed|ing)?\s+(?:in|with)\b|adulterat\p{L}*|fake|sahte|taklit|مغشوش|مخلوط\s+ب|خلط|dicampur|palsu/iu;
  if (d.split(/(?<=[.!?\n])\s+/).some((x) => OTHER.test(x) && ACCUSE.test(x) && !/container|konteyn|حاوية|kontainer/i.test(x))) block.push("suggests the buyer's supplier mixes or fakes product; unproven, leave it out");
  if (/freight[^.\n]{0,30}(?:very|so|extremely) (?:high|expensive)|affects? all suppliers|navlun çok yüksek|tüm tedarikçileri etkil/i.test(d)) warn.push("says freight is very high or affects all suppliers; say our price helps offset freight");
  const q = (d.match(/[?？؟]/g) ?? []).length; if (q > 2) warn.push(`${q} questions; ask one or two`);
  // shape, size, grade or packing asked about the sample when the owner meant the order
  const SAMPLE = /\bsamples?\b|numune\p{L}*|nunune\p{L}*|عين(?:ة|ات)|sampel|contoh/iu, SPEC = /shape|size|grade|packing|şekil\p{L}*|boyut\p{L}*|ölçü\p{L}*|kalite\p{L}*|\bmm\b|milim|ukuran|bentuk|شكل|حجم|مقاس/iu;
  if (!SAMPLE.test(ctx.ownerText ?? "") && d.split(/(?<=[.!?？؟\n])\s*/).some((x) => /[?？؟]/.test(x) && SAMPLE.test(x) && SPEC.test(x)))
    block.push("asks the sample's shape or size; ask about the order instead (say \"sample\" in your words if you really mean the sample)");
  if (ctx.followUpRightAway && /^(?:hi|hello|dear|merhaba|selam|السلام|مرحب|halo)/i.test(d.trim())) warn.push("greeting in a follow-up sent right after your last message");
  if (/proforma|pro forma|\bpi\b|بروفورما/i.test(d) && !/proforma|pro forma|\bpi\b|invoice|fatura|فاتورة/i.test(buyer)) warn.push("mentions a proforma the buyer did not ask for; a calculation comes first");
  // stated (not asked) shape, size, packing or port that the buyer never gave
  for (const sent of d.split(/(?<=[.!\n])\s+/)) {
    if (/[?？؟]/.test(sent)) continue;
    const s = sent.toLowerCase();
    if (/\bcubes?\b|küp|مكعب/.test(s) && !/cube|küp|kup\b|مكعب/.test(buyer) && /(?:your|for you|sizin|لك)/.test(s)) warn.push("states cubes for the buyer's order; he did not say the shape");
    if (/mersin|ambarl|iskenderun/.test(s) && !/mersin|ambarl|iskenderun/.test(buyer) && /(?:to|için|ile|إلى)/.test(s) && !/known|bildiğimiz|only/.test(s)) warn.push("assumes the delivery port; confirm it");
  }
  // prices under the owner's floor (private facts), line by line, with the inner-box floor when the line is about inner boxes
  const floors = ctx.facts?.floors ?? {};
  for (const line of d.split("\n")) {
    const l = line.toLowerCase(), prices = [...line.matchAll(/(?:usd|\$)\s*([\d.,]{3,7})|([\d.,]{3,7})\s*(?:usd|\$)/gi)].map((m) => parseFloat((m[1] ?? m[2]).replace(/[.,](?=\d{3}\b)/g, "").replace(",", "."))).filter((n) => n > 100 && n < 5000);
    if (!prices.length) continue;
    for (const [grade, f] of Object.entries(floors)) {
      if (!l.includes(grade.toLowerCase())) continue;
      const parts = line.split(/\s\/\s/);                                          // "USD 1,550 (master box) / USD 1,700 (inner box)"
      for (const part of parts) {
        const inner = /inner|iç kutu|ic kutu|علبة داخلية|1 ?kg/i.test(part), floor = inner ? f.inner ?? f.master : f.master;
        const ps = [...part.matchAll(/(?:usd|\$)\s*([\d.,]{3,7})|([\d.,]{3,7})\s*(?:usd|\$)/gi)].map((m) => parseFloat((m[1] ?? m[2]).replace(/[.,](?=\d{3}\b)/g, "").replace(",", ".")));
        if (floor && ps.some((p) => p > 100 && p < floor)) block.push(`${grade}${inner ? " with inner box" : ""} priced under your floor`);
      }
    }
  }
  return { block: [...new Set(block)], warn: [...new Set(warn)], fixed };
}
