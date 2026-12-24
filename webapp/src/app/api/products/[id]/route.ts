import { NextResponse } from "next/server";
import { load, save, audit } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = (await req.json()) as Partial<{ listPriceUsdT: number; listPriceAltUsdT: number; supplierPriceUsdT: number; supplierPriceAltUsdT: number }>;
  const s = load();
  const p = s.products.find((x) => x.id === id);
  if (!p) return NextResponse.json({ error: "not found" }, { status: 404 });
  const bad = (["listPriceUsdT", "listPriceAltUsdT", "supplierPriceUsdT", "supplierPriceAltUsdT"] as const).find((k) => b[k] !== undefined && p[k] !== undefined && !(Number.isFinite(b[k]) && b[k]! > 0 && b[k]! < 100000));
  if (bad) return NextResponse.json({ error: "A price must be a number above 0. Nothing was saved." }, { status: 400 });
  if (b.listPriceUsdT && b.listPriceUsdT > 0) p.listPriceUsdT = b.listPriceUsdT;
  if (b.listPriceAltUsdT !== undefined && p.listPriceAltUsdT !== undefined && b.listPriceAltUsdT > 0) p.listPriceAltUsdT = b.listPriceAltUsdT;
  if (b.supplierPriceUsdT && b.supplierPriceUsdT > 0) p.supplierPriceUsdT = b.supplierPriceUsdT;
  if (b.supplierPriceAltUsdT !== undefined && p.supplierPriceAltUsdT !== undefined && b.supplierPriceAltUsdT > 0) p.supplierPriceAltUsdT = b.supplierPriceAltUsdT;
  audit(s, "owner", "product.updated", `${p.id} ${JSON.stringify(b)}`);
  save(s);
  return NextResponse.json({ ok: true });
}
