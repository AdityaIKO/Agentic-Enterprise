/** Which charcoal a letter offers. It follows what the company itself sells, not the country it is in. A company that lives from shisha reads about shisha
 *  charcoal first and the rest in one sentence. Every other charcoal company, also one we know little about, gets the whole range: all four products by
 *  name, what fits them best first, so nobody thinks that we have one product only (the owner's wish). Pure. */
import type { Category, Lead } from "../types";

export const RANGE: Record<Category, { name: string; short: string }> = {
  coconut: { name: "coconut shisha charcoal", short: "coconut shisha charcoal" }, "bbq-coconut": { name: "coconut shell BBQ briquettes", short: "coconut shell BBQ briquettes" },
  hardwood: { name: "hardwood lump charcoal (Halaban, Tamarind and mixed)", short: "hardwood lump charcoal" }, sawdust: { name: "sawdust briquettes", short: "sawdust briquettes" },
};
/** Under every letter to a new company: the company, no person. */
export const SIGN = "PT Kraka Coal Indonesia\nkrakacoal.com";
const ALL: Category[] = ["coconut", "bbq-coconut", "hardwood", "sawdust"];
const SHISHA = /shisha|sheesha|hookah|hooka\b|nargil|narghil|argile|water ?pipe|wasserpfeife|waterpijp|chicha|cachimba|narguil|fajka wodna|\bfajki wodn|شيش|أراكيل|اركيل|معسل|물담배|シーシャ|水タバコ/i;
const GRILL = /\bbbq\b|barbe[cq]|\bgrill|\bbraai|gastro|horeca|restaurant|steak|lump ?wood|lump charcoal|holzkohle|houtskool|briquet|briket|charbon de bois|carb[oó]n vegetal|carv[aã]o vegetal|churrasc|mangal\b|ocakba|węgiel drzewny|firewood|brennholz|bush[- ]?wood|barbacoa|شواء|مشاوي|مطاعم|숯불|고깃집|성형탄|참숯|비장탄|オガ炭|備長炭|木炭|焼肉|焼鳥/i;
const PRESSED = /sawdust|pressed|ogatan|oga-?tan|성형탄|オガ炭/i, COCO_BBQ = /coconut|coco\b|kokos|briquet|briket/i, WOOD = /lump|hardwood|bush[- ]?wood|holzkohle|houtskool|charbon de bois|firewood|brennholz|restaurant|gastro|참숯|비장탄|備長炭/i;
/** What a charcoal trader there most likely sells when nothing is known about the company. */
const USUAL: Record<string, Category> = { "South Korea": "sawdust", Japan: "hardwood" };
/** Countries of the EU among the markets: from 30 December 2026 wood charcoal needs an origin file there (small importers from 30 June 2027). */
const EU = new Set(["Germany", "Netherlands", "France", "Spain", "Poland", "Belgium", "Italy", "Austria"]);

export interface Offer { lead: Category; second?: Category; rest: Category[]; why: string; all: boolean /* the letter names all four products side by side */; origin?: boolean /* wood into the EU is offered: the owner must know about the origin file */ }
export function offerFor(l: Pick<Lead, "companyName" | "country" | "notes" | "scan" | "prospect">): Offer {
  const t = [l.companyName, l.notes, l.prospect?.evidence, l.scan?.title, l.scan?.description, ...(l.scan?.terms ?? [])].filter(Boolean).join(" "), shisha = SHISHA.test(t), grill = GRILL.test(t), eu = EU.has(l.country), arm = l.prospect?.arm.category;
  let lead: Category, second: Category | undefined, why: string;
  if (shisha && !grill) { lead = "coconut"; why = "they sell for shisha"; }
  else if (grill) {
    const order = ([PRESSED.test(t) ? "sawdust" : null, eu ? "bbq-coconut" : null, WOOD.test(t) ? "hardwood" : null, COCO_BBQ.test(t) ? "bbq-coconut" : null, arm && arm !== "coconut" ? arm : null, "bbq-coconut", "hardwood"] as (Category | null)[]).filter((x, i, a): x is Category => !!x && a.indexOf(x) === i);
    if (shisha) { lead = arm && arm !== "coconut" ? arm : "coconut"; second = lead === "coconut" ? order[0] : "coconut"; why = "they sell for shisha and for the grill"; } else { [lead, second] = order; why = "they sell charcoal for the grill and restaurants, not for shisha"; }
  } else { lead = arm ?? USUAL[l.country] ?? "coconut"; why = "nothing we found says which charcoal they sell, and this sells best there"; }
  const all = !shisha || grill;
  return { lead, second, rest: ALL.filter((c) => c !== lead && c !== second), why, all, ...(eu && (all || [lead, second].some((c) => c === "hardwood" || c === "sawdust")) ? { origin: true } : {}) };
}
const and = (x: string[]) => (x.length > 1 ? `${x.slice(0, -1).join(", ")} and ${x.at(-1)}` : x[0] ?? "");
export const offered = (o: Offer) => and([o.lead, ...(o.second ? [o.second] : [])].map((c) => RANGE[c].name));
export const restNames = (o: Offer) => and(o.rest.map((c) => RANGE[c].short));
/** For the owner, above the letter. */
export const offerNote = (o: Offer) => `${o.all ? `Names all four products, ${RANGE[o.lead].short} first, because ${o.why}.` : `Offers ${and([o.lead, ...(o.second ? [o.second] : [])].map((c) => RANGE[c].short))} first, because ${o.why}; the other products in one sentence.`}${o.origin ? " Wood charcoal into the EU needs the origin file (EUDR) from 30 December 2026, for small importers from 30 June 2027: ask your supplier for it before you promise it." : ""}`;
/** Everything we export, what fits them best first. */
export const range = (o: Offer): Category[] => [o.lead, ...(o.second ? [o.second] : []), ...o.rest];
const NAMED: Record<Category, RegExp> = { coconut: /shisha|hookah|nargil|water ?pipe/i, "bbq-coconut": /coconut[^.;\n]{0,45}(bbq|barbecue|grill|briquet)|(bbq|barbecue|grill)[^.;\n]{0,45}coconut/i, hardwood: /hardwood|lump/i, sawdust: /sawdust/i };
/** The products an English text (or the English meaning of a letter) does not name. */
export const missing = (text: string): Category[] => ALL.filter((c) => !NAMED[c].test(text));
/** Does a waiting letter speak about the wrong charcoal? */
export function offTopic(text: string, o: Offer): boolean { const s = SHISHA.test(text), g = GRILL.test(text) || /hardwood|sawdust/i.test(text); return o.lead === "coconut" ? !s && g : s && !g; }
