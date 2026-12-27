import type { Category, Order, Product } from "../types";
import { CATEGORY_LABEL } from "./rfq";
import { EU } from "../market/watch";

export const HS: Record<Category, { code: string; text: string }> = {
  coconut: { code: "4402.20", text: "Wood charcoal (including shell or nut charcoal): of shell or nut" },
  "bbq-coconut": { code: "4402.20", text: "Wood charcoal (including shell or nut charcoal): of shell or nut" },
  hardwood: { code: "4402.90", text: "Wood charcoal (including shell or nut charcoal): other" },
  sawdust: { code: "4402.90", text: "Wood charcoal: other (carbonised sawdust)" },
};

export interface DocItem { name: string; why: string; owner: "you" | "lab" | "supplier" | "forwarder" | "buyer" }
/** Is this document ticked? Older entries hold the short name ("Bill of lading"), so the start of the name counts too; one certificate never ticks another. */
export const isDone = (name: string, done: string[]) => done.some((x) => name === x || name.toLowerCase().startsWith(x.toLowerCase()));

/** Checklist of documents commonly needed. It is a starting point: always confirm with the buyer, the forwarder and the destination customs broker. */
export function checklist(o: Pick<Order, "country" | "category" | "incoterm">): DocItem[] {
  const items: DocItem[] = [
    { name: "Commercial invoice", why: "Basis for customs value and payment.", owner: "you" },
    { name: "Packing list", why: "Bags, weights, container and seal numbers.", owner: "you" },
    { name: "Bill of lading (draft, then original)", why: "Title to goods; issued by the carrier after loading.", owner: "forwarder" },
    { name: "Certificate of analysis (lab test per batch)", why: "Proof of moisture, ash, fixed carbon, calorific value (krakacoal.com tests every batch).", owner: "lab" },
    { name: "MSDS / safety data sheet", why: "Every line asks for it. It must say UN 1361, class 4.2: since 1 January 2026 no test frees charcoal from that.", owner: "you" },
    { name: "Dangerous goods declaration (UN 1361, class 4.2)", why: "Signed by you as the shipper. Without it, or with a wrong one, the line refuses the container or charges a penalty.", owner: "you" },
    { name: "Weathering certificate per batch", why: "Production and packing dates: at least 14 days of rest, or steam or nitrogen treatment instead.", owner: "supplier" },
    { name: "Container packing certificate (vanning survey)", why: "At most 40 °C when packed, approved packaging, 30 cm free under the roof. Several lines want it from a surveyor.", owner: "forwarder" },
    { name: "Certificate of origin", why: "Preferential duty or buyer requirement.", owner: "you" },
  ];
  const c = o.country;
  if (c === "Saudi Arabia") items.push({ name: "SABER conformity certificate / shipment certificate (SASO)", why: "Usually one certificate per shipment, applied for by the importer before customs. Let the buyer confirm it for charcoal.", owner: "buyer" });
  if (c === "United Arab Emirates") items.push({ name: "ESMA / local conformity documents (if required)", why: "Confirm with the UAE buyer.", owner: "buyer" });
  const wood = o.category === "hardwood" || o.category === "sawdust";
  if (EU.includes(c)) items.push(wood ? { name: "EUDR origin file (coordinates, harvest dates, legality)", why: "The importer files the statement from it: from 30 December 2026, small companies from 30 June 2027. Collect it per batch from the supplier.", owner: "supplier" }
    : { name: "Statement on the raw material (coconut shell only)", why: "The EU deforestation rule most likely does not cover coconut charcoal; with this the importer can show why. They confirm it with their customs office.", owner: "you" });
  if (wood) items.push({ name: "V-Legal document (ask first)", why: "Indonesia asks for it for many wood products. Whether your charcoal needs it is not clear to us: ask the forwarder before you book.", owner: "forwarder" });
  items.push({ name: "Halal certificate (only if the buyer asks)", why: "Some buyers ask for it; site lists Halal as available on request.", owner: "you" });
  if (o.incoterm === "CIF") items.push({ name: "Insurance certificate", why: "Required under CIF.", owner: "you" });
  items.push({ name: "Export declaration (PEB)", why: "Indonesian customs export declaration, filed by the forwarder.", owner: "forwarder" });
  return items;
}

export function invoiceDraft(o: Order, prod: Product, seller = "PT. Kraka Coal Indonesia") {
  const hs = HS[o.category];
  const total = o.qtyT * o.priceUsdT;
  return [
    `COMMERCIAL INVOICE (DRAFT)  -  ${o.id}`,
    `Seller: ${seller}`,
    `Buyer: ${o.buyer}, ${o.country}`,
    `Goods: ${prod.name} (${CATEGORY_LABEL[o.category]}), ${o.qtyT} MT, ${prod.packing}`,
    `HS code (verify with your customs broker): ${hs.code}  -  ${hs.text}`,
    `Terms: ${o.incoterm} ${o.incoterm === "FOB" ? "Central Java" : o.destination}`,
    `Unit price: USD ${o.priceUsdT} per MT    Total: USD ${total.toLocaleString("en-US")}`,
    `Payment: ${o.dpPercent}% down payment, balance before release of original documents (edit to match the contract).`,
    `Latest shipment date: ${o.deadline}`,
  ].join("\n");
}

export function packingListDraft(o: Order, prod: Product, bagKg: number) {
  const bags = Math.ceil((o.qtyT * 1000) / bagKg);
  return [
    `PACKING LIST (DRAFT)  -  ${o.id}`,
    `Goods: ${prod.name}`,
    `Packing: ${bags} boxes/bags of ${bagKg} kg = ${(bags * bagKg / 1000).toFixed(2)} MT net`,
    `Container: 1 x ${o.container} (seal and container numbers: to be filled by the warehouse after stuffing)`,
    `Gross weight: to be filled after weighing`,
  ].join("\n");
}
