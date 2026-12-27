/** The next steps of a deal as proposals, in one place: the quote, the order, the purchase order, the payment reminder. The buttons in the app and the
 *  autopilot use the same functions, so a price, a floor check or a text cannot differ between them. Nothing here sends or commits anything. */
import { routeWarning } from "../market/watch";
import type { Inquiry, Order, Product, Store } from "../types";
import { propose } from "../store";
import { emit } from "../agents/bus";
import { nextOrderId } from "../governance";
import { claimsCheck } from "../agents/marketing";
import { procurementPlan } from "../agents/procurement";
import { reminderDraft, type Receivable } from "../agents/finance";
import { floorFob, quote, type QuoteResult } from "../agents/quote";
import { estimateFreight } from "../agents/freight";
import { MOQ } from "../agents/rfq";
import { isLargeOrder, largeOrderNote } from "../agents/orders";
import type { Told } from "./messages";

const DEFAULT_GRADE = { coconut: "coco-premium", "bbq-coconut": "bbq-coco-premium", sawdust: "saw-bc", hardwood: "hard-tamarind" } as const;
export interface Priced { product: Product; q: QuoteResult; price: number; withInner: boolean; sure: boolean; rest?: boolean /* the supplier's days do not hold the 14 days of rest */; freight?: { perTon: number; date: string; cfr: number } }   // freight: only when he asked for a delivered price and a recent forwarder quote exists. sure: the buyer named the grade, or there is only one
/** The offer for an inquiry: which product, and the price the rules give. The text, the button and the proposal all use this price. */
export function priceFor(s: Store, inq: Inquiry): Priced | null {
  const p = inq.parsed, inCat = s.products.filter((x) => x.category === p.category), id = p.productId ?? (inCat.length === 1 ? inCat[0].id : p.category ? DEFAULT_GRADE[p.category] : "");
  const product = s.products.find((x) => x.id === id); if (!product || !p.qtyT || !p.container || !p.country || inq.clarify?.needed) return null;
  const withInner = /inner|iç kutu|1\s*kg (box|retail)/i.test(inq.raw) && !!product.listPriceAltUsdT;
  const q = quote({ product, qtyT: p.qtyT, container: p.container, incoterm: p.incoterm ?? "FOB", country: p.country, targetPriceUsdT: p.targetPriceUsdT, withInner }, s.settings);
  const price = q.verdict === "accept" ? p.targetPriceUsdT! : q.verdict === "counter" && q.counterUsdT ? Math.min(q.counterUsdT, q.listFobUsdT) : q.listFobUsdT;
  const out: Priced = { product, q, price, withInner, sure: !!p.productId || inCat.length === 1, rest: s.suppliers.find((y) => y.id === product.supplierId)?.rest === "add" };
  if (p.incoterm === "CIF" || p.incoterm === "CFR") { const e = estimateFreight(s, p.destination ?? p.country, p.container, s.today, undefined, p.country); if (e && !e.stale) { const perTon = Math.round(e.usd / MOQ[p.container].max); out.freight = { perTon, date: e.cited.map((c) => c.quotedOn).sort().at(-1)!, cfr: Math.round(price) + perTon }; } }
  return out;
}
export function quoteText(inq: Inquiry, x: Priced): string {
  const p = inq.parsed;
  return [`Hello${p.buyerName ? ` ${p.buyerName}` : ""},`, "", `Thank you for your inquiry. We can supply ${x.product.name}, ${p.qtyT} tonnes in ${Math.max(1, x.q.containers)} x ${p.container} container${x.q.containers > 1 ? "s" : ""}.`,
    `Price: USD ${x.price} per tonne FOB Central Java${x.withInner ? ", with 1 kg inner boxes" : ""}. ${x.freight ? `Sea freight to ${p.destination ?? p.country} is now about USD ${x.freight.perTon} per tonne (forwarder quote of ${x.freight.date}), so about USD ${x.freight.cfr} per tonne delivered to the port. Freight changes every week or two; the product price stays.` : `Sea freight to ${p.destination ?? p.country} is not included.`}`, `Packing: ${x.withInner ? "10 kg master box with 1 kg inner boxes" : x.product.packing}. Specification: ${x.product.spec}.`,
    `Production takes about ${p.container === "20ft" ? 10 : 14} days, plus ${x.rest ? "14 days of rest that the sea rules for charcoal ask for and " : ""}3-6 days for packing. Every batch is lab-verified before shipment.`, "A down payment is needed to start production. Which payment terms do you prefer?",
    p.missing.filter((m) => !/payment|incoterm|buyer/i.test(m)).length ? `To finalise the quote, could you confirm: ${p.missing.filter((m) => !/payment|incoterm|buyer/i.test(m)).join(", ")}?` : "", "", "Iko, PT Kraka Coal Indonesia"].filter((l, i, a) => l || a[i - 1]).join("\n");
}
export function proposeQuote(s: Store, inq: Inquiry, x: Priced, t: Told, why = "") {
  const floor = floorFob(x.product, s.settings, x.q.listFobUsdT, x.withInner); if (x.price < floor) throw new Error(`USD ${x.price} is below the floor USD ${floor}. Only you can approve a lower price as a separate exception.`);
  const chk = claimsCheck(t.text, s.settings), route = routeWarning(s, inq.parsed.country, `${inq.parsed.incoterm ?? ""} ${inq.raw}`), p = propose(s, { agent: "Quote agent", level: 2, title: `Send quote reply for ${inq.id} (${x.product.name}, USD ${x.price}/t FOB)`,
    summary: [why, x.sure ? "" : `He did not name a grade: priced with ${x.product.name}.`, x.q.verdictText, `Margin at this price: about USD ${Math.round((x.price - x.q.supplierPriceUsdT) * inq.parsed.qtyT!).toLocaleString("en-US")}.`, "Price is at or above the floor.", chk.ok ? "Claims check passed." : `Claims check FLAGGED: ${chk.flags.join(", ")}. Review before sending.`, route ? `\nMarket watch: ${route}` : "", t.meaning ? `\nIn English: ${t.meaning}` : ""].filter(Boolean).join(" "),
    detail: t.text, action: { type: "send_quote", data: { inquiryId: inq.id, priceUsdT: x.price, productId: x.product.id } } });
  emit(s, "quote.proposed", "Quote agent", { inquiryId: inq.id, proposalId: p.id }); return p;
}

export function proposeOrder(s: Store, inq: Inquiry, prod: Product, price: number, o: { buyer?: string; why?: string } = {}) {
  const p = inq.parsed; if (!p.country || !p.qtyT || !p.container) throw new Error("An order needs the quantity, the container and the country: fill them in on the inquiry first.");
  const deadline = p.deadline && p.deadline > s.today ? p.deadline : new Date(Date.now() + 45 * 86400000).toISOString().slice(0, 10);
  const order: Order = { id: nextOrderId(s), buyer: o.buyer || p.buyerName || "New buyer", country: p.country!, destination: p.destination ?? p.country!, productId: prod.id, category: prod.category, qtyT: p.qtyT!, container: p.container!, incoterm: "FOB", priceUsdT: price, dpPercent: 30, deadline, status: "confirmed", supplierId: prod.supplierId, poStatus: "none" };
  const large = isLargeOrder(order.qtyT, s.settings), value = order.qtyT * price;
  return propose(s, { agent: "Sales agent", large, level: large ? 3 : 2, title: `${large ? "LARGE ORDER: " : ""}Create order ${order.id}: ${order.qtyT} t ${prod.name} to ${order.destination} at USD ${price}/t`,
    summary: `${o.why ? `${o.why} ` : ""}Value USD ${value.toLocaleString("en-US")}, markup ${((100 * (price - prod.supplierPriceUsdT)) / prod.supplierPriceUsdT).toFixed(1)}% over supplier price, ${order.dpPercent}% down payment, deadline ${deadline}.${large ? ` ${largeOrderNote(s.settings)}` : ""}`,
    action: { type: "create_order", data: { order, inquiryId: inq.id } } });
}
export function proposePo(s: Store, o: Order, why = "") {
  const prod = s.products.find((x) => x.id === o.productId); if (!prod) throw new Error("order not found");
  const plan = procurementPlan(o, prod, s);
  return propose(s, { agent: "Procurement agent", level: 2, title: `Send purchase order for ${o.id} to ${plan.chosen.supplier.name}${plan.usedBackup ? " (backup supplier)" : ""}`,
    summary: `${why ? `${why} ` : ""}${o.qtyT} t ${prod.name}, cost USD ${plan.supplierCostUsd.toLocaleString("en-US")}, gross margin USD ${plan.grossMarginUsd.toLocaleString("en-US")}, ready about ${plan.chosen.readyDate}. ${plan.risks[0] ?? "No risk flagged."}`, detail: plan.poText, action: { type: "send_po", data: { orderId: o.id, supplierId: plan.chosen.supplier.id } } });
}
export function proposeReminder(s: Store, r: Receivable, t?: Told) {
  return propose(s, { agent: "Finance agent", level: 2, title: `Payment reminder for ${r.invoice.id} (${r.status})`, summary: `USD ${r.invoice.amountUsd.toLocaleString("en-US")} from ${r.order?.buyer ?? "buyer"}, due ${r.invoice.due}.${t?.meaning ? ` In English: ${t.meaning}` : ""}`, detail: t?.text ?? reminderDraft(r), action: { type: "send_reminder", data: { invoiceId: r.invoice.id } } });
}
