/** What the owner may change about a supplier: everything. Which grades are bought from whom is kept on the product (first choice and backup), because a
 *  purchase order starts from the product; here it is read and set from the supplier's side. */
import type { Category, Product, Store, Supplier } from "./types";

export const LINES: [Category, string][] = [["coconut", "Coconut shisha"], ["bbq-coconut", "Coconut BBQ"], ["sawdust", "Sawdust"], ["hardwood", "Hardwood"]];
export type Part = "first" | "backup" | "";
export type SupplierInput = Partial<Omit<Supplier, "id" | "rest">> & { rest?: string; grades?: Record<string, Part> };
export const partOf = (p: Product, id: string): Part => (p.supplierId === id ? "first" : p.backupSupplierId === id ? "backup" : "");
export const gradesOf = (s: Pick<Store, "products">, id: string): Record<string, Part> => Object.fromEntries(s.products.map((p) => [p.id, partOf(p, id)]));

const LIMIT = { capacityTPerMonth: [100000, "Tons a month"], leadDays20ft: [365, "Days for a 20 ft"], leadDays40ft: [365, "Days for a 40 ft"], packingDays: [60, "Packing days"] } as const;
const line = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** One grade from this supplier: first choice, backup, or not. Every grade keeps a first choice, or purchase orders for it would have no supplier. */
export function setGrade(s: Store, productId: string, id: string, to: Part): void {
  const p = s.products.find((x) => x.id === productId); if (!p) throw new Error("This grade does not exist."); const now = partOf(p, id); if (now === to) return;
  if (to === "first") { const old = p.supplierId; p.supplierId = id; if (p.backupSupplierId === id || !p.backupSupplierId) p.backupSupplierId = s.suppliers.some((x) => x.id === old) ? old : undefined; return; }
  if (now === "first") { if (!p.backupSupplierId) throw new Error(`${p.name} is bought only from this supplier. Make another one the first choice for it, then change it here.`); p.supplierId = p.backupSupplierId; p.backupSupplierId = undefined; }
  if (to === "backup") p.backupSupplierId = id; else if (p.backupSupplierId === id) p.backupSupplierId = undefined;
}
/** Checks and takes over what was typed. Throws with a sentence for the owner; the caller's transaction then saves nothing. */
export function applySupplier(s: Store, p: Supplier, b: SupplierInput): void {
  if (b.name !== undefined) { const n = line(b.name, 80); if (n.length < 2) throw new Error("Give the supplier a name."); if (s.suppliers.some((x) => x !== p && x.name.toLowerCase() === n.toLowerCase())) throw new Error("A supplier with that name already exists."); p.name = n; }
  if (b.region !== undefined) p.region = line(b.region, 80) || "not entered";
  if (b.categories !== undefined) { const c = LINES.map(([k]) => k).filter((k) => Array.isArray(b.categories) && b.categories.includes(k)); if (!c.length) throw new Error("Tick at least one product line."); p.categories = c; }
  for (const [k, [max, label]] of Object.entries(LIMIT) as [keyof typeof LIMIT, readonly [number, string]][]) if (b[k] !== undefined) { const v = Number(b[k]); if (!Number.isFinite(v) || v < 0 || v > max) throw new Error(`${label}: enter a number from 0 to ${max.toLocaleString("en-US")}.`); p[k] = v; }
  if (b.reliability !== undefined) { const v = Number(b.reliability); if (!Number.isFinite(v) || v < 0 || v > 1) throw new Error("On time: enter a number from 0 to 100 percent."); p.reliability = v; }
  if (b.paymentTerms !== undefined) p.paymentTerms = line(b.paymentTerms, 200) || "not entered";
  if (typeof b.active === "boolean") p.active = b.active;
  if (b.rest !== undefined) p.rest = b.rest === "in" || b.rest === "add" ? b.rest : undefined;
  if (b.role === "primary" || b.role === "backup") p.role = b.role;
  for (const [k, max] of [["contact", 80], ["phone", 40], ["email", 120]] as const) if (b[k] !== undefined) p[k] = line(b[k], max) || undefined;
  if (p.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email)) throw new Error("This e-mail address does not look right.");
  if (b.notes !== undefined) p.notes = String(b.notes ?? "").trim().slice(0, 1000) || undefined;
  if (b.grades) { for (const [g, to] of Object.entries(b.grades)) if (to === "first" || to === "backup" || to === "") setGrade(s, g, p.id, to);
    const mine = s.products.filter((x) => partOf(x, p.id)); if (mine.length) { p.role = mine.some((x) => partOf(x, p.id) === "first") ? "primary" : "backup"; p.categories = LINES.map(([k]) => k).filter((k) => p.categories.includes(k) || mine.some((x) => x.category === k)); } }
}
/** Takes a supplier off the list. One with orders stays (untick "In use" instead); a grade bought only there needs another first choice first. */
export function dropSupplier(s: Store, id: string): Supplier {
  const p = s.suppliers.find((x) => x.id === id); if (!p) throw new Error("This supplier does not exist."); const n = s.orders.filter((o) => o.supplierId === id).length;
  if (n) throw new Error(`${p.name} has ${n} ${n === 1 ? "order" : "orders"} on file, so it stays in the list. Untick "In use" to stop buying there.`);
  for (const x of s.products) if (partOf(x, id)) setGrade(s, x.id, id, ""); s.suppliers = s.suppliers.filter((x) => x !== p); return p;
}
