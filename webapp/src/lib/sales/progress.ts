/** What happened to an order in the real world, recorded in one place: money received, a vessel booked, a document done, a container on its way.
 *  Finance, logistics, the B/L check, the vessel tracker and the lead stages all read these records. Only the owner records them. */
import type { Order, Shipment, Store } from "../types";
import { audit } from "../store";
import { syncLeads } from "../agents/registry";
import { checklist } from "../agents/docs";

const DATE = /^\d{4}-\d{2}-\d{2}$/, orderOf = (s: Store, id: string): Order => { const o = s.orders.find((x) => x.id === id.trim().toUpperCase()); if (!o) throw new Error(`No order ${id}.`); return o; };
/** An invoice was paid. After the down payment the balance invoice is made, so the rest of the money is followed up as well. */
export function markPaid(s: Store, invoiceId: string, by = "owner"): string {
  const v = s.invoices.find((x) => x.id === invoiceId.trim().toUpperCase()); if (!v) throw new Error(`No invoice ${invoiceId}.`); if (v.paid) return `${v.id} was already marked paid.`;
  v.paid = true; const o = s.orders.find((x) => x.id === v.orderId); audit(s, by, "invoice.paid", `${v.id} USD ${v.amountUsd} (${o?.buyer ?? "?"})`); let more = "";
  if (v.kind === "DP" && o && !s.invoices.some((x) => x.orderId === o.id && x.kind === "Balance")) {
    const bal = { id: `INV-${o.id.replace("SO-", "")}-BAL`, orderId: o.id, kind: "Balance" as const, amountUsd: Math.max(0, Math.round(o.qtyT * o.priceUsdT) - v.amountUsd), due: o.deadline, paid: false };
    s.invoices.push(bal); more = ` Balance invoice ${bal.id} made: USD ${bal.amountUsd.toLocaleString("en-US")}, due ${bal.due} (the latest shipment date).`; audit(s, "Finance agent", "invoice.created", `${bal.id} USD ${bal.amountUsd}, due ${bal.due}`);
  }
  const done = o && s.invoices.filter((x) => x.orderId === o.id).every((x) => x.paid) && s.invoices.some((x) => x.orderId === o.id && x.kind === "Balance");
  if (o && done && s.shipments.some((x) => x.orderId === o.id && x.status === "arrived")) o.status = "closed";
  for (const p of s.proposals) if (p.status === "pending" && p.action.type === "send_reminder" && (p.action.data as { invoiceId?: string }).invoiceId === v.id) { p.status = "rejected"; p.decidedAt = new Date().toISOString(); p.reason = { code: "timing", text: "paid" }; p.redraftNote = "Closed: the invoice was paid."; }
  syncLeads(s); return `${v.id} is paid (USD ${v.amountUsd.toLocaleString("en-US")}).${more}`;
}
/** A wrong click: the invoice is open again. A balance invoice made by it goes away if nothing was paid on it. */
export function markUnpaid(s: Store, invoiceId: string, by = "owner"): string {
  const v = s.invoices.find((x) => x.id === invoiceId.trim().toUpperCase()); if (!v?.paid) throw new Error(`${invoiceId} is not marked paid.`); v.paid = false;
  if (v.kind === "DP") s.invoices = s.invoices.filter((x) => !(x.orderId === v.orderId && x.kind === "Balance" && !x.paid && x.id === `INV-${v.orderId.replace("SO-", "")}-BAL`));
  audit(s, by, "invoice.reopened", v.id); return `${v.id} is open again.`;
}

export interface Booking { orderId: string; carrier: string; vessel: string; closing: string; etd: string; eta: string }
export function book(s: Store, b: Booking, by = "owner"): Shipment {
  const o = orderOf(s, b.orderId), t = (x: string) => String(x ?? "").trim().slice(0, 80);
  for (const k of ["closing", "etd", "eta"] as const) if (!DATE.test(b[k] ?? "") || Number.isNaN(Date.parse(b[k]))) throw new Error(`${k === "closing" ? "Closing" : k.toUpperCase()} must be a date like 2027-01-31.`);
  if (!(b.closing <= b.etd && b.etd < b.eta)) throw new Error("The dates must follow each other: closing, then departure (ETD), then arrival (ETA)."); if (!t(b.carrier) || !t(b.vessel)) throw new Error("Give the carrier and the vessel.");
  let sh = s.shipments.find((x) => x.orderId === o.id); const v = { carrier: t(b.carrier), vessel: t(b.vessel), closing: b.closing, etd: b.etd, eta: b.eta };
  if (sh) Object.assign(sh, v); else { const n = Math.max(0, ...s.shipments.map((x) => parseInt(x.id.replace(/\D/g, ""), 10) || 0)) + 1; sh = { id: `SH-${String(n).padStart(2, "0")}`, orderId: o.id, status: "booked", docsDone: [], ...v }; s.shipments.push(sh); }
  audit(s, by, "shipment.booked", `${sh.id} for ${o.id}: ${v.carrier}, ${v.vessel}, closing ${v.closing}, ETD ${v.etd}, ETA ${v.eta}`); syncLeads(s); return sh;
}
export function docDone(s: Store, orderId: string, name: string, done: boolean, by = "owner"): Shipment {
  const o = orderOf(s, orderId), sh = s.shipments.find((x) => x.orderId === o.id); if (!sh) throw new Error(`${o.id} has no booking yet.`); if (!checklist(o).some((d) => d.name === name)) throw new Error("Unknown document.");
  const first = (x: string) => x.toLowerCase().split(" ")[0]; sh.docsDone = sh.docsDone.filter((x) => !name.toLowerCase().includes(first(x))); if (done) sh.docsDone.push(name);
  if (sh.status === "booked" && sh.docsDone.length) sh.status = "docs"; audit(s, by, "shipment.document", `${sh.id}: ${name} ${done ? "done" : "open again"}`); return sh;
}
export const SHIP_STEPS: Shipment["status"][] = ["booked", "docs", "gated-in", "sailed", "arrived"];
export function moveShipment(s: Store, orderId: string, to: Shipment["status"], by = "owner"): Shipment {
  const o = orderOf(s, orderId), sh = s.shipments.find((x) => x.orderId === o.id); if (!sh) throw new Error(`${o.id} has no booking yet.`); if (!SHIP_STEPS.includes(to)) throw new Error("Unknown step.");
  sh.status = to; if (to === "sailed" || to === "arrived") o.status = "shipped"; const inv = s.invoices.filter((x) => x.orderId === o.id); if (to === "arrived" && inv.length > 1 && inv.every((x) => x.paid)) o.status = "closed";
  audit(s, by, "shipment.status", `${sh.id}: ${to} on ${s.today}`); syncLeads(s); return sh;
}
