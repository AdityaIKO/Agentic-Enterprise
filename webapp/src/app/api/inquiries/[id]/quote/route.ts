import { NextResponse } from "next/server";
import { load, transact } from "@/lib/store";
import { priceFor, proposeQuote, quoteText } from "@/lib/sales/steps";
import { tellBuyer } from "@/lib/sales/messages";
import { buyerKey } from "@/lib/agents/customer";

export const dynamic = "force-dynamic";

/** The reply to the buyer is a proposal: nothing is sent until the owner approves it. The price comes from the rules (steps.ts), never from the page or the
 *  model, and the floor is checked again there. The text is written in the buyer's language when a model is connected. */
export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, s0 = load(), inq = s0.inquiries.find((i) => i.id === id);
  if (!inq) return NextResponse.json({ error: "inquiry not found" }, { status: 404 });
  if (inq.clarify?.needed) return NextResponse.json({ error: `This inquiry needs clarification first (missing: ${inq.clarify.missing.join(", ")}). Ask the buyer, or fill it in on the inquiry page.` }, { status: 400 });
  const x = priceFor(s0, inq); if (!x) return NextResponse.json({ error: `Missing: ${inq.parsed.missing.join(", ")}. Ask the buyer first.` }, { status: 400 });
  const t = await tellBuyer(s0, "Quote agent", { purpose: "It is the offer he asked for: thank him briefly, give the price and what it includes, and ask how he wants to go on.", base: quoteText(inq, x), must: [x.price, inq.parsed.qtyT!], buyer: s0.buyers?.[buyerKey(inq).id], country: inq.parsed.country ?? undefined, raw: inq.raw });
  try {
    const p = transact((s) => { const i = s.inquiries.find((y) => y.id === id)!, now = priceFor(s, i); if (!now || now.price !== x.price) throw new Error("The price or the inquiry changed while the text was written. Try again."); return proposeQuote(s, i, now, t); });
    return NextResponse.json({ proposalId: p.id });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 400 }); }
}
