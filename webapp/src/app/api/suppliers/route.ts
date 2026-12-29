import { NextResponse } from "next/server";
import { emit } from "@/lib/agents/bus";
import { transact, audit } from "@/lib/store";
import { applySupplier, type SupplierInput } from "@/lib/suppliers";
import type { Supplier } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Add a supplier. Numbers not known yet can stay at the defaults (krakacoal.com lead times); payment terms stay "not entered" until filled in. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as SupplierInput;
  try {
    const id = transact((s) => {
      let n = s.suppliers.length + 1; while (s.suppliers.some((x) => x.id === `S-${n}`)) n++;
      const p: Supplier = { id: `S-${n}`, name: "", region: "not entered", categories: [], role: "primary", capacityTPerMonth: 50, leadDays20ft: 10, leadDays40ft: 14, packingDays: 4, reliability: 0.8, paymentTerms: "not entered", active: true };
      s.suppliers.push(p); applySupplier(s, p, { ...b, name: b.name ?? "", categories: b.categories ?? [], active: true });
      audit(s, "owner", "supplier.added", `${p.id} ${p.name} (${p.categories.join(", ")}, ${p.role})`); emit(s, "supplier.changed", "owner", { supplierId: p.id, active: true, reliability: p.reliability }); return p.id;
    });
    return NextResponse.json({ ok: true, id });
  } catch (e) { const m = (e as Error).message; return NextResponse.json({ error: m }, { status: /already exists/.test(m) ? 409 : 400 }); }
}
