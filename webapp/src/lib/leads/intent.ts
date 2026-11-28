/** What the buyer means, not only what he typed.
 *  Buyers write in trade shorthand, with typos, and often ask one thing while needing another ("can tamarind be made in 6 gen?" means
 *  "I want a hexagon BBQ briquette that burns long"). Two parts, both rules, no model:
 *   - a trade glossary that turns shorthand into plain terms (6 gen = altıgen = hexagon; demirhindi = tamarind; kül oranı = ash content);
 *     the thinker and the reply writer get the matches next to the conversation;
 *   - a few intent patterns for the questions that come up again and again: a shape on a product that cannot take it, purity ("single raw
 *     material or mixed?"), ash, and a buyer coming back after weeks. Each gives what he asked, what he needs, and the closest thing we offer.
 *  The thinker model refines this (think.ts); the draft must answer the need, not only the words. */
import type { BuyerProfile } from "../types";

/** JavaScript's \b only knows ASCII letters, so "şans" or an Arabic word never matches it. ub() swaps it for a Unicode word boundary. */
const B = "(?:(?<![\\p{L}\\p{N}])(?=[\\p{L}\\p{N}])|(?<=[\\p{L}\\p{N}])(?![\\p{L}\\p{N}]))";
export const ub = (re: RegExp) => new RegExp(re.source.split("\\b").join(B), re.flags.includes("u") ? re.flags : re.flags + "u");

export interface Term { re: RegExp; term: string; means: string }
export const GLOSSARY: Term[] = [
  { re: ub(/\b6\s*['’]?\s*gen\b|\baltı\s*gen\b|\baltıgen\p{L}*|\baltigen\p{L}*|\bhexa\s*gon\p{L}*/iu), term: "6 gen / altıgen", means: "hexagon (the hexagonal pressed briquette with a hole in the middle)" },
  { re: ub(/\bdemir\s*hindi\p{L}*/iu), term: "demirhindi", means: "tamarind (hardwood lump charcoal)" },
  { re: ub(/\bmangal\p{L}*/iu), term: "mangal", means: "BBQ / grill" },
  { re: ub(/\bnargile\p{L}*|\bhookah\b|شيشة|أرجيلة|ارجيلة/iu), term: "nargile / shisha", means: "shisha (hookah) charcoal" },
  { re: ub(/\bkül\s*oran\p{L}*|\bkül\b|رماد\p{L}*/iu), term: "kül oranı / رماد", means: "ash content" },
  { re: ub(/\btalaş\p{L}*|\btalas\b|\bserbuk\s*gergaji\b/iu), term: "talaş", means: "sawdust (sawdust briquette)" },
  { re: ub(/\bhindistan\s*ceviz\p{L}*|جوز\s*الهند/iu), term: "hindistan cevizi", means: "coconut (coconut shell charcoal)" },
  { re: ub(/\bkarışık\p{L}*|\bkarisik\p{L}*|\bmixed\b|\bmix\b|مخلوط\p{L}*/iu), term: "karışık / mixed", means: "mixed raw materials (purity question)" },
  { re: ub(/\btek\s*hammadde\p{L}*|\bsingle\s*raw\s*material|\bpure\b|\bsaf\b|%\s*100|100\s*%/iu), term: "tek hammadde / pure", means: "made from one raw material only (purity question)" },
  { re: ub(/\byanma\s*süre\p{L}*|\bburn(?:ing)?\s*time\b|مدة\s*الاشتعال/iu), term: "yanma süresi", means: "burn time" },
  { re: ub(/\bkıvılcım\p{L}*|\bspark\p{L}*|شرار\p{L}*/iu), term: "kıvılcım", means: "sparking (a quality complaint)" },
  { re: ub(/\bkoku\p{L}*|\bsmell\p{L}*|\bodou?r\p{L}*|رائحة/iu), term: "koku", means: "smell (a quality question)" },
  { re: ub(/\bçubuk\p{L}*|\bstick\p{L}*|\bfinger\p{L}*|أصابع/iu), term: "çubuk / finger", means: "stick shape" },
  { re: ub(/\bküp\p{L}*|\bkup\b|\bcube\p{L}*|مكعب\p{L}*/iu), term: "küp", means: "cube shape" },
];
/** The glossary entries found in the buyer's words, as "term = meaning". */
export function termsIn(texts: string[]): string[] {
  const t = texts.join("\n"); return GLOSSARY.filter((g) => g.re.test(t)).map((g) => `${g.term} = ${g.means}`);
}

export interface Need { asked: string; needs: string; closest?: string; answer?: string; byRules: boolean }
const HARDWOOD = ub(/\bdemir\s*hindi\p{L}*|\btamarind\p{L}*|\bhalaban\p{L}*|\bhardwood\b|\blump\b|\bodun\s*kömür\p{L}*|\bsert\s*ağaç\p{L}*/iu);
const SHAPED = ub(/\b6\s*['’]?\s*gen\b|\baltı\s*gen\b|\baltıgen\p{L}*|\baltigen\p{L}*|\bhexa\p{L}*|\bbriket\p{L}*|\bbriquet\p{L}*|\bküp\p{L}*|\bcube\p{L}*|\bşekil\p{L}*|\bform\p{L}*|\bpress\p{L}*/iu);
const CAN = ub(/\bşans\p{L}*|\bmümkün\b|\bolur\s*mu\b|\bvar\s*mı\b|\byap(?:abilir|ma|ar)\p{L}*|\bcan\s+you\b|\bpossible\b|ممكن\b|تقدر\p{L}*/iu);
const PURITY = ub(/\btek\s*hammadde\p{L}*|\bkarışık\p{L}*|\bkarisik\p{L}*|\bmixed\b|\bpure\b|\bsaf\b|100\s*%|%\s*100|\bwood\s+mixed|\bodun\s+kar\p{L}*|مخلوط\p{L}*|نقي\b/iu);
const ASH = ub(/\bkül\b|\bkül\s*oran\p{L}*|\bash\b|رماد\p{L}*/iu);
const HELLO_ONLY = ub(/^\s*(merhaba|selam|selamlar|hello|hi|hey|halo|salam|مرحبا|السلام عليكم|سلام)\s*[!.]*\s*$/iu);
const DAY = 86400000;

/** The rules' reading of what the buyer needs, from his last message and the conversation. Undefined when no pattern fits. */
export function ruleNeed(b: BuyerProfile, now = Date.now()): Need | undefined {
  const th = b.thread ?? [], last = [...th].reverse().find((m) => m.from === "buyer"); if (!last) return undefined;
  const t = last.text, prev = [...th].reverse().find((m) => m !== last && Date.parse(m.t) < Date.parse(last.t));
  const gapDays = prev ? (Date.parse(last.t) - Date.parse(prev.t)) / DAY : 0;
  if (HELLO_ONLY.test(t) && gapDays >= 14)
    return { asked: "a greeting", needs: `to pick up the conversation again after ${Math.round(gapDays)} days; he may have questions or be ready to order`, answer: "Welcome him back and ask whether he needs help or has decided to order. Do not repeat earlier quantities, prices or arguments.", byRules: true };
  if (HARDWOOD.test(t) && SHAPED.test(t) && CAN.test(t))
    return { asked: "whether hardwood (tamarind, halaban) can be pressed into a shape such as the hexagon", needs: "a shaped BBQ briquette (most likely the hexagon with a hole) that burns long, like hardwood", closest: "Hardwood comes as natural lump only. The hexagonal briquette with a hole is made as coconut shell BBQ briquette and as sawdust briquette.", answer: "Say in one line that hardwood comes as lump only, then name the two hexagonal briquettes. Do not offer to check with the factory or explain why.", byRules: true };
  if (PURITY.test(t))
    return { asked: "whether the product is made from one raw material or mixed", needs: "to be sure the briquette is not mixed with wood or fillers before he chooses", answer: "Say the main raw material plainly (coconut shell charcoal, not mixed with wood). Do not say 100% or pure, and do not describe the binder.", byRules: true };
  if (ASH.test(t))
    return { asked: "the ash content", needs: "to judge the quality against what he buys or knows", answer: "Give the catalogue ash figure for the product he is asking about, and that batches can vary slightly. Do not call BBQ charcoal low ash.", byRules: true };
  return undefined;
}

export function needLines(n?: Need): string[] {
  if (!n) return [];
  return [`He asked: ${n.asked}.`, `He needs: ${n.needs}.`, ...(n.closest ? [`Closest we offer: ${n.closest}`] : []), ...(n.answer ? [`How to answer: ${n.answer}`] : [])];
}
