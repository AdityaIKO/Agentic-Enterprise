import { NextResponse } from "next/server";
import { emit } from "@/lib/agents/bus";
import { transact, audit } from "@/lib/store";
import type { Category, Supplier } from "@/lib/types";

export const dynamic = "force-dynamic";
const CATS: Category[] = ["coconut", "bbq-coconut", "sawdust", "hardwood"];

/** Add a supplier. Numbers you do not know yet can stay at the defaults (krakacoal.com lead times); payment terms stay "not entered" until you fill them in. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as Partial<Supplier>;
  const name = (b.name ?? "").trim(), region = (b.region ?? "").trim();
  const categories = (Array.isArray(b.categories) ? b.categories : []).filter((c): c is Category => CATS.includes(c as Category));
  if (name.length < 2) return NextResponse.json({ error: "Give the supplier a name." }, { status: 400 });
  if (!categories.length) return NextResponse.json({ error: "Tick at least one product line." }, { status: 400 });
  const num = (v: unknown, d: number, max: number) => (typeof v === "number" && v >= 0 && v <= max ? v : d);
  const p = transact((s) => {
    if (s.suppliers.some((x) => x.name.toLowerCase() === name.toLowerCase())) return null;
    let n = s.suppliers.length + 1; while (s.suppliers.some((x) => x.id === `S-${n}`)) n++;
    const sp: Supplier = { id: `S-${n}`, name, region: region || "not entered", categories, role: b.role === "backup" ? "backup" : "primary",
      capacityTPerMonth: num(b.capacityTPerMonth, 50, 100000), leadDays20ft: num(b.leadDays20ft, 10, 365), leadDays40ft: num(b.leadDays40ft, 14, 365), packingDays: num(b.packingDays, 4, 60),
      reliability: Math.min(1, Math.max(0, typeof b.reliability === "number" ? b.reliability : 0.8)), paymentTerms: (b.paymentTerms ?? "").trim() || "not entered", active: true };
    s.suppliers.push(sp);
    audit(s, "owner", "supplier.added", `${sp.id} ${sp.name} (${sp.categories.join(", ")}, ${sp.role})`);
    emit(s, "supplier.changed", "owner", { supplierId: sp.id, active: true, reliability: sp.reliability });
    return sp;
  });
  if (!p) return NextResponse.json({ error: "A supplier with that name already exists." }, { status: 409 });
  return NextResponse.json({ ok: true, id: p.id });
}
