import { NextResponse } from "next/server";
import { emit } from "@/lib/agents/bus";
import { load, save, audit } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = (await req.json()) as Partial<{ name: string; region: string; role: "primary" | "backup"; capacityTPerMonth: number; leadDays20ft: number; leadDays40ft: number; packingDays: number; reliability: number; paymentTerms: string; active: boolean; rest: string }>;
  const s = load();
  const p = s.suppliers.find((x) => x.id === id);
  if (!p) return NextResponse.json({ error: "not found" }, { status: 404 });
  for (const k of ["capacityTPerMonth", "leadDays20ft", "leadDays40ft", "packingDays"] as const) if (typeof b[k] === "number" && b[k]! >= 0) p[k] = b[k]!;
  if (typeof b.reliability === "number") p.reliability = Math.min(1, Math.max(0, b.reliability));
  if (typeof b.paymentTerms === "string") p.paymentTerms = b.paymentTerms || "not entered";
  if (typeof b.active === "boolean") p.active = b.active;
  if (b.rest === "in" || b.rest === "add") p.rest = b.rest; else if (b.rest === "") p.rest = undefined;
  if (typeof b.name === "string" && b.name.trim().length >= 2) p.name = b.name.trim();
  if (typeof b.region === "string") p.region = b.region.trim() || "not entered";
  if (b.role === "primary" || b.role === "backup") p.role = b.role;
  audit(s, "owner", "supplier.updated", `${p.id} ${JSON.stringify(b)}`);
  emit(s, "supplier.changed", "owner", { supplierId: p.id, active: p.active, reliability: p.reliability });
  save(s);
  return NextResponse.json({ ok: true });
}
