import { NextResponse } from "next/server";
import { transact } from "@/lib/store";
import { priceFor, proposeOrder } from "@/lib/sales/steps";

export const dynamic = "force-dynamic";

/** The buyer agreed: file the order for approval. Without a price in the request, the price is the one the quote rules give. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as { priceUsdT?: number; buyer?: string; productId?: string };
  try {
    const p = transact((s) => {
      const inq = s.inquiries.find((i) => i.id === id); if (!inq) throw new Error("inquiry not found");
      const q = inq.parsed, x = priceFor(s, inq), prod = s.products.find((y) => y.id === (body.productId ?? q.productId)) ?? x?.product, price = Number(body.priceUsdT) > 0 ? Number(body.priceUsdT) : x?.price ?? prod?.listPriceUsdT;
      if (!prod || !price || !q.qtyT || !q.container || !q.country) throw new Error(`Missing: ${q.missing.join(", ")}. Ask the buyer first.`);
      return proposeOrder(s, inq, prod, price, { buyer: body.buyer });
    });
    return NextResponse.json({ proposalId: p.id });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: (e as Error).message === "inquiry not found" ? 404 : 400 }); }
}
