/** The example records KCMAS was shipped with (three orders, their invoices and shipment, six made-up leads, the spending of five channels), and how to
 *  take them out again. Only a record that still carries the shipped number AND the shipped name counts as an example, so nothing the owner entered is
 *  ever touched. Suppliers and prices stay: they are the owner's to correct, and the pages mark the ones that still hold example numbers. */
import type { Store, Supplier } from "./types";
import { seedStore } from "./seed";

let shipped: Store | null = null;
const seed = () => (shipped ??= seedStore());
export const exampleOrder = (o?: { id: string; buyer: string }) => !!o && seed().orders.some((x) => x.id === o.id && x.buyer === o.buyer);
export const exampleLead = (l?: { id: string; source: string; companyName: string }) => !!l && l.source === "sample" && seed().leads.some((x) => x.id === l.id && x.companyName === l.companyName);
/** Still the numbers KCMAS came with: nobody has entered the real ones yet. */
export const exampleSupplier = (p: Supplier) => { const x = seed().suppliers.find((y) => y.id === p.id); return !!x && (["name", "capacityTPerMonth", "leadDays20ft", "leadDays40ft", "packingDays", "reliability"] as const).every((k) => x[k] === p[k]); };

export interface Cleaned { orders: number; invoices: number; shipments: number; leads: number; channels: number; inquiries: number; proposals: number }
/** The text of the "Try an example" and "Simulate an inquiry" buttons. */
const PRESSED = /Hookah Supply GmbH/;
/** Takes the examples out of s, and everything that hangs from them: proposals, buyer profiles, lead records, tracking. */
export function removeExamples(s: Store): Cleaned {
  const orders = new Set(s.orders.filter(exampleOrder).map((o) => o.id)), leads = new Set(s.leads.filter(exampleLead).map((l) => l.id));
  const inq = new Set(s.inquiries.filter((i) => i.source?.from === "SAMPLE" || (PRESSED.test(i.raw) && !i.source?.phoneHash)).map((i) => i.id));
  const ships = new Set(s.shipments.filter((x) => orders.has(x.orderId)).map((x) => x.id)), bills = new Set(s.invoices.filter((x) => orders.has(x.orderId)).map((x) => x.id));
  const now = { orders: s.orders.length, invoices: s.invoices.length, shipments: s.shipments.length, leads: s.leads.length, channels: s.channels.length, inquiries: s.inquiries.length, proposals: s.proposals.length };
  const about = (d: unknown) => { const x = (d ?? {}) as { orderId?: string; leadId?: string; inquiryId?: string; invoiceId?: string; shipmentId?: string; order?: { id?: string; buyer?: string } }; return (!!x.orderId && orders.has(x.orderId)) || (!!x.leadId && leads.has(x.leadId)) || (!!x.inquiryId && inq.has(x.inquiryId)) || (!!x.invoiceId && bills.has(x.invoiceId)) || (!!x.shipmentId && ships.has(x.shipmentId)) || (!!x.order?.id && exampleOrder({ id: x.order.id, buyer: x.order.buyer ?? "" })); };
  s.proposals = s.proposals.filter((p) => !about(p.action.data));
  s.invoices = s.invoices.filter((x) => !bills.has(x.id)); s.shipments = s.shipments.filter((x) => !ships.has(x.id)); s.orders = s.orders.filter((o) => !orders.has(o.id));
  s.leads = s.leads.filter((l) => !leads.has(l.id)); s.inquiries = s.inquiries.filter((i) => !inq.has(i.id));
  s.channels = s.channels.filter((c) => !seed().channels.some((x) => x.id === c.id && x.spendUsd === c.spendUsd && x.qualifiedRfqs === c.qualifiedRfqs));
  const gone = new Set<string>(), went = new Set([...orders, ...inq]);                      // a buyer who exists only because of an example: no number, no conversation, nothing else on file
  for (const [id, b] of Object.entries(s.buyers ?? {})) { const refs = b.timeline.map((x) => x.ref).filter(Boolean) as string[]; if (!b.phone && !b.thread?.length && refs.length && refs.every((x) => went.has(x) || !/^(SO|INQ|RFQ)-/.test(x))) { delete s.buyers![id]; gone.add(id); } }
  for (const [id, r] of Object.entries(s.leadRecords ?? {})) if ((r.prospectId && leads.has(r.prospectId)) || (r.buyerId && gone.has(r.buyerId))) delete s.leadRecords![id];
  for (const m of [s.vessels, s.blChecks, s.shipmentDecisions]) for (const k of Object.keys(m ?? {})) if (ships.has(k)) delete (m as Record<string, unknown>)[k];
  s.examples = "removed";
  return { orders: now.orders - s.orders.length, invoices: now.invoices - s.invoices.length, shipments: now.shipments - s.shipments.length, leads: now.leads - s.leads.length, channels: now.channels - s.channels.length, inquiries: now.inquiries - s.inquiries.length, proposals: now.proposals - s.proposals.length };
}
/** A new, empty KCMAS: products, suppliers and settings to correct, and no made-up business. */
export function cleanStore(): Store { const s = seedStore(); removeExamples(s); return s; }
export const cleanedLine = (c: Cleaned) => { const n = (x: number, one: string, many = `${one}s`) => (x ? `${x} ${x === 1 ? one : many}` : ""); return [n(c.orders, "order"), n(c.invoices, "invoice"), n(c.shipments, "shipment"), n(c.leads, "made-up lead"), n(c.inquiries, "test inquiry", "test inquiries"), n(c.channels, "advertising channel"), n(c.proposals, "suggestion")].filter(Boolean).join(", "); };
