/** Fills the price and freight blanks of a drafted reply from the owner's own figures: his price sheet and the forwarder quotes he stored.
 *  The model never writes a price; it leaves a named blank, and this code puts the owner's number in it. Nothing is filled when a figure is not
 *  certain: the buyer's grade must be known, the price must be the owner's (not the illustrative one the app starts with) and the freight quote
 *  must be recent. What was filled and from where is shown under the draft, and the owner still decides whether to send it. */
import type { BuyerProfile, Product, Store } from "../types";
import type { Assist } from "./assist";
import { seedStore } from "../seed";
import { estimateFreight } from "../agents/freight";
import { inquiriesOf } from "./interest";
import { MOQ } from "../agents/rfq";

let sheet: Map<string, number> | null = null;
/** The prices the app ships with are examples. A product still at its example price has no real price yet. */
export const isExamplePrice = (p: Product) => (sheet ??= new Map(seedStore().products.map((x) => [x.id, x.listPriceUsdT]))).get(p.id) === p.listPriceUsdT;
const n = (x: number) => Math.round(x).toLocaleString("en-US");

export interface Figures { product: Product; fob: number; packing: string; freight?: { perTon: number; date: string; cfr: number } }
/** The owner's figures for what this buyer asked, or why there are none. */
export function figuresFor(s: Store, b: BuyerProfile): Figures | { why: string } {
  const inqs = inquiriesOf(s, b), grades = [...new Set(inqs.map((i) => i.parsed.productId).filter((x): x is string => !!x))], last = inqs.at(-1)?.parsed;
  const cat = [...inqs].reverse().find((i) => i.parsed.category)?.parsed.category, inCat = s.products.filter((p) => p.category === cat);
  const id = grades.length === 1 ? grades[0] : !grades.length && inCat.length === 1 ? inCat[0].id : undefined;
  const product = s.products.find((p) => p.id === id); if (!product) return { why: grades.length > 1 ? "he asked about more than one grade" : "the grade is not known yet" };
  if (isExamplePrice(product)) return { why: `${product.name} still has the example price: set your real one on Products and it is filled in for you` };
  const text = (b.thread ?? []).filter((m) => m.from === "buyer").map((m) => m.text).join("\n"), inner = /inner|iç kutu|ic kutu|1 ?k[gğ] (?:box|kutu)|علبة داخلية/i.test(text) && !!product.listPriceAltUsdT;
  const fob = inner ? product.listPriceAltUsdT! : product.listPriceUsdT, f: Figures = { product, fob, packing: inner ? "with 1 kg inner boxes" : "10 kg master box" };
  const where = [...inqs].reverse().find((i) => i.parsed.destination || i.parsed.country)?.parsed, box = [...inqs].reverse().find((i) => i.parsed.container)?.parsed.container ?? last?.container;
  if (where && box) {
    const e = estimateFreight(s, where.destination ?? where.country!, box, s.today, undefined, where.country ?? undefined);
    if (e && !e.stale) { const perTon = Math.round(e.usd / MOQ[box].max); f.freight = { perTon, date: e.cited.map((c) => c.quotedOn).sort().at(-1)!, cfr: Math.round(fob) + perTon }; }
  }
  return f;
}

/** The blanks the writer model is told to use, so code can recognise them. */
export const BLANKS = { fob: "[FOB PRICE]", freight: "[FREIGHT PER TON]", freightDate: "[FREIGHT DATE]", cfr: "[CIF PRICE]" } as const;
/** The draft with every blank filled that the owner's figures answer. Anything else stays blank for him. */
export function fillDraft(s: Store, b: BuyerProfile, a: Assist): Assist {
  if (!a.ok || !a.draft || !Object.values(BLANKS).some((x) => a.draft!.includes(x))) return a;
  const f = figuresFor(s, b); if ("why" in f) return { ...a, decide: [...(a.decide ?? []), `Price left blank: ${f.why}.`] };
  const alt = !!f.product.listPriceAltUsdT, values: [string, string | undefined, string][] = [
    [BLANKS.fob, `${n(f.fob)}${alt && f.packing.startsWith("10") && !/master/i.test(a.draft) ? " (master box)" : ""}`, `FOB USD ${n(f.fob)}/t for ${f.product.name}, ${f.packing} (your price sheet)`],
    [BLANKS.freight, f.freight && n(f.freight.perTon), f.freight ? `freight USD ${n(f.freight.perTon)}/t (your forwarder quote of ${f.freight.date})` : ""],
    [BLANKS.freightDate, f.freight?.date, ""], [BLANKS.cfr, f.freight && n(f.freight.cfr), f.freight ? `delivered USD ${n(f.freight.cfr)}/t = FOB + freight` : ""]];
  let draft = a.draft, meaning = a.meaning ?? ""; const said: string[] = [], done: string[] = [];
  for (const [blank, value, from] of values) if (value && draft.includes(blank)) { draft = draft.split(blank).join(value); meaning = meaning.split(blank).join(value); done.push(blank); if (from) said.push(from); }
  if (!done.length) return a;
  const left = Object.values(BLANKS).filter((x) => draft.includes(x));
  return { ...a, draft, meaning, filled: said, decide: [...(a.decide ?? []).filter((d) => !done.some((x) => d.includes(x))), ...(left.length && !f.freight ? ["No recent freight quote for this port: add one with /rate and it is filled in next time."] : [])] };
}
