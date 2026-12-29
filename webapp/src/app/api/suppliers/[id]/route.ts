import { NextResponse } from "next/server";
import { emit } from "@/lib/agents/bus";
import { transact, audit } from "@/lib/store";
import { applySupplier, dropSupplier, type SupplierInput } from "@/lib/suppliers";

export const dynamic = "force-dynamic";
const fail = (e: unknown) => { const m = (e as Error).message; return NextResponse.json({ error: m }, { status: m === "not found" ? 404 : /already exists/.test(m) ? 409 : 400 }); };

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, b = (await req.json().catch(() => ({}))) as SupplierInput;
  try {
    transact((s) => {
      const p = s.suppliers.find((x) => x.id === id); if (!p) throw new Error("not found"); applySupplier(s, p, b);
      const { phone, email, contact, notes, ...shown } = b; void phone; void email; void contact; void notes;      // who the person is stays out of the log
      audit(s, "owner", "supplier.updated", `${p.id} ${JSON.stringify(shown)}`.slice(0, 900)); emit(s, "supplier.changed", "owner", { supplierId: p.id, active: p.active, reliability: p.reliability });
    });
    return NextResponse.json({ ok: true });
  } catch (e) { return fail(e); }
}
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try { const name = transact((s) => { const p = dropSupplier(s, id); audit(s, "owner", "supplier.removed", `${p.id} ${p.name}`); return p.name; }); return NextResponse.json({ ok: true, name }); } catch (e) { return fail(e); }
}
