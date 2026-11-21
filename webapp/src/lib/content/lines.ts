/** Product lines for content: six lines instead of ten grades. Content talks about a line; grades and prices stay in quotes.
 *  A line's spec is built from the stored product specs (ranges across its grades), so no new claim is invented. Pure. */
import type { Category, Product } from "../types";

export type LineId = "coconut" | "coconut-bbq" | "sawdust" | "halaban" | "tamarind" | "mixed";
export interface Line { id: LineId; name: string; category: Category; productIds: string[]; variety?: string }
export const LINES: Line[] = [
  { id: "coconut", name: "Coconut shisha charcoal", category: "coconut", productIds: ["coco-platinum", "coco-premium", "coco-medium"] },
  { id: "coconut-bbq", name: "Coconut shell BBQ charcoal", category: "bbq-coconut", productIds: ["bbq-coco-premium"] },
  { id: "sawdust", name: "Sawdust charcoal", category: "sawdust", productIds: ["saw-ab", "saw-bc", "saw-cd"] },
  { id: "halaban", name: "Hardwood: Halaban", category: "hardwood", productIds: ["hard-halaban"], variety: "Halaban" },
  { id: "tamarind", name: "Hardwood: Tamarind", category: "hardwood", productIds: ["hard-tamarind"], variety: "Tamarind" },
  { id: "mixed", name: "Hardwood: Mixed", category: "hardwood", productIds: ["hard-mixed"] },
];
export const LINE_IDS = LINES.map((l) => l.id);
export const lineById = (id: string) => LINES.find((l) => l.id === id);
export const isLine = (id: unknown): id is LineId => typeof id === "string" && LINE_IDS.includes(id as LineId);

const nums = (re: RegExp, specs: string[]) => specs.flatMap((s) => { const m = s.match(re); return m ? m.slice(1).filter(Boolean).map((x) => +x.replace(/,/g, "")) : []; });
const range = (v: number[]) => { const lo = Math.min(...v), hi = Math.max(...v); return lo === hi ? `${lo}` : `${lo}-${hi}`; };

/** The line as a product the content templates understand. No price fields are used by content; they are zero here so none can leak. */
export function lineProduct(line: LineId, products: Product[]): Product {
  const l = lineById(line)!; const ps = l.productIds.map((id) => products.find((p) => p.id === id)).filter((p): p is Product => !!p);
  if (!ps.length) throw new Error(`no products for line ${line}`);
  let spec = ps[0].spec;
  if (l.category === "coconut") {
    const ash = nums(/Ash\s*([\d.]+)\s*(?:[-–]\s*([\d.]+))?\s*%/i, ps.map((p) => p.spec)), burn = nums(/burn\s*([\d.]+)\s*(?:[-–]\s*([\d.]+))?\s*h/i, ps.map((p) => p.spec));
    if (ash.length && burn.length) spec = `Ash ${range(ash)}%, burn ${range(burn)} h`;
  } else if (l.category === "sawdust") {
    const len = nums(/Up to\s*(\d+)\s*cm/i, ps.map((p) => p.spec)); if (len.length) spec = `Up to ${Math.max(...len)} cm`;
  }
  return { id: `line-${line}`, category: l.category, name: l.name, variety: l.variety, spec, packing: ps[0].packing, listPriceUsdT: 0, supplierId: ps[0].supplierId, supplierPriceUsdT: 0 } as Product;
}
export const lineProducts = (products: Product[]) => LINES.map((l) => lineProduct(l.id, products));
/** Which line a stored product (grade) belongs to. */
export const lineOfProduct = (productId: string): LineId | undefined => LINES.find((l) => l.productIds.includes(productId))?.id;
