import "../content/test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import { transactAsync, transact, load, propose } from "../store";
import { logLeadMessage, logKnownBuyerMessage } from "./leadin";
import { addOwnerMessage } from "../leads/conversation";
import { decide } from "../governance";
import { syncLeads, leadOfBuyer, findLead, linksOf, getLead, setNote, recentChanges, QUIET_DAYS } from "./registry";
import { measure } from "./goals";
import type { Lead } from "../types";

const PH = "+90 532 444 2399";
const lead = () => { const b = Object.values(load().buyers!).find((x) => x.phone?.masked.endsWith("99"))!; return leadOfBuyer(load(), b.id)!; };

test("a new buyer gets one lead ID, named the owner's way, and the inquiry carries it", async () => {
  const r = await transactAsync((s) => logLeadMessage(s, PH, "Merhaba, 26 ton, Mersin, cube 26 mm hindistan cevizi nargile kömürü, CIF Mersin"));
  assert.equal(r.kind, "inquiry"); if (r.kind !== "inquiry") return;
  const l = leadOfBuyer(load(), r.buyer.id)!;
  assert.match(l.id, /^LEAD-\d{4}$/); assert.equal(l.origin, "inbound");
  assert.match(l.name, /^Turkey 2399 Shisha$/, l.name);
  assert.equal(load().inquiries.find((i) => i.id === r.inquiry.id)!.leadId, l.id);
  assert.equal(l.stage, "specs_known", "product and quantity are known from the first message");
  assert.match(l.history.at(-1)!.reason, /product and quantity known/);
  assert.equal(findLead(load(), "2399")!.id, l.id); assert.equal(findLead(load(), r.buyer.code!)!.id, l.id); assert.equal(findLead(load(), l.id)!.id, l.id);
});

test("the stage moves forward from what happens, with the reason kept", async () => {
  const b = Object.values(load().buyers!).find((x) => x.phone?.masked.endsWith("99"))!;
  transact((s) => addOwnerMessage(s, s.buyers![b.id], "Platinum 1.650 USD per ton CIF Mersin, 40ft, payment 50% advance"));
  assert.equal(lead().stage, "quoted"); assert.match(lead().history.at(-1)!.reason, /price or terms/);
  await transactAsync((s) => logKnownBuyerMessage(s, b.code!, "Fiyat yüksek, indirim yapabilir misiniz?"));
  assert.equal(lead().stage, "negotiating");
  await transactAsync((s) => logKnownBuyerMessage(s, b.code!, "Deneme amaçlı 2 kg numune gönderebilir misiniz?"));
  assert.equal(lead().stage, "sample");
  const h = lead().history.map((x) => x.to); assert.deepEqual(h.slice(-3), ["quoted", "negotiating", "sample"]);
  assert.ok(recentChanges(load(), 1).some(({ r }) => r.id === lead().id));
});

test("an order, its invoice and shipment carry the lead ID; paid and shipped follow", () => {
  const l = lead(), inq = load().inquiries.find((i) => i.leadId === l.id)!;
  const p = transact((s) => propose(s, { agent: "Sales agent", level: 2, title: "Create order", summary: "x", action: { type: "create_order", data: { inquiryId: inq.id, order: { id: "SO-8801", buyer: "Mehmet", country: "Turkey", destination: "Mersin", productId: inq.parsed.productId, category: "coconut", qtyT: 26, container: "40ft", incoterm: "CIF", priceUsdT: 1650, dpPercent: 50, deadline: "2027-01-30", status: "confirmed", poStatus: "none" } } } }));
  transact((s) => decide(s, p.id, "approved"));
  const o = load().orders.find((x) => x.id === "SO-8801")!;
  assert.equal(o.leadId, l.id); assert.equal(o.inquiryId, inq.id); assert.equal(lead().stage, "order");
  const L = linksOf(load(), lead()); assert.ok(L.orders.includes("SO-8801") && L.invoices.includes("INV-8801-DP") && L.proposals.includes(p.id));
  transact((s) => { s.invoices.find((x) => x.id === "INV-8801-DP")!.paid = true; s.shipments.push({ id: "SH-8801", orderId: "SO-8801", status: "sailed" } as never); syncLeads(s); });
  assert.equal(lead().stage, "shipped"); assert.ok(linksOf(load(), lead()).shipments.includes("SH-8801"));
});

test("lost is proposed, never set; rejecting keeps the stage; a new message reopens a quiet lead", async () => {
  const r = await transactAsync((s) => logLeadMessage(s, "+961 3 777 1388", "Need shisha charcoal, 1x20ft to Beirut, Platinum"));
  if (r.kind !== "inquiry") return assert.fail();
  const id = leadOfBuyer(load(), r.buyer.id)!.id;
  transact((s) => { s.buyers![r.buyer.id].deal = { stage: "lost", why: "bought from someone else", t: new Date().toISOString() }; syncLeads(s); });
  assert.notEqual(getLead(load(), id)!.stage, "lost");
  const p = load().proposals.find((x) => x.action.type === "lead_status" && (x.action.data as any).leadId === id && x.status === "pending")!;
  assert.ok(p, "a proposal waits for the owner");
  transact((s) => syncLeads(s)); assert.equal(load().proposals.filter((x) => x.action.type === "lead_status" && (x.action.data as any).leadId === id).length, 1, "no repeat proposals");
  transact((s) => decide(s, p.id, "rejected", "owner", { reason: { code: "facts", text: "he is still interested" } }));
  assert.notEqual(getLead(load(), id)!.stage, "lost");
  // quiet after 21 days, back on a new message
  transact((s) => { const b = s.buyers![r.buyer.id]; b.deal = { stage: "asking", why: "", t: b.firstSeen }; for (const m of b.thread ?? []) m.t = new Date(Date.now() - (QUIET_DAYS + 2) * 86400000).toISOString(); syncLeads(s); });
  assert.equal(getLead(load(), id)!.stage, "quiet");
  await transactAsync((s) => logKnownBuyerMessage(s, r.buyer.code!, "Hello again, still interested in the Platinum price"));
  const back = getLead(load(), id)!; assert.notEqual(back.stage, "quiet"); assert.match(back.history.at(-1)!.reason, /wrote again after being quiet/);
});

test("outbound prospects get a lead too; their Lead finder status follows the registry; duplicates are proposed as merges", () => {
  const l: Lead = { id: "LD-test1", companyName: "Rahaal Box", country: "Saudi Arabia", type: "importer", notes: "", source: "import", status: "contacted", score: 70, tier: "A", reasons: [], flags: [], outreach: [{ step: 1, at: new Date().toISOString() }], createdAt: new Date().toISOString() };
  transact((s) => { s.leads.push(l); syncLeads(s); });
  const r = load().leadRecords && Object.values(load().leadRecords!).find((x) => x.prospectId === "LD-test1")!;
  assert.ok(r); assert.equal(r!.origin, "outbound"); assert.equal(r!.name, "Rahaal Box, Saudi Arabia");
  // the same company writes on WhatsApp under its name
  transact((s) => { const b = Object.values(s.buyers!)[0]; s.buyers!["b-rahaal"] = { ...structuredClone(b), id: "b-rahaal", code: "B-777", name: "Rahaal Box", country: "Saudi Arabia", phone: undefined, thread: [{ t: new Date().toISOString(), from: "buyer", text: "hi" }, { t: new Date().toISOString(), from: "owner", text: "hello" }, { t: new Date().toISOString(), from: "buyer", text: "need samples" }] } as never; syncLeads(s); });
  const m = load().proposals.find((p) => p.action.type === "lead_merge" && p.status === "pending")!;
  assert.ok(m, "a merge is proposed, not done");
  transact((s) => decide(s, m.id, "approved"));
  const kept = getLead(load(), (m.action.data as any).keep)!, dropped = load().leadRecords![(m.action.data as any).drop];
  assert.equal(dropped.mergedInto, kept.id); assert.ok(kept.prospectId === "LD-test1" && kept.buyerId === "b-rahaal");
  assert.equal(load().leads.find((x) => x.id === "LD-test1")!.status, "replied", "outbound status updated from the buyer's replies");
  assert.equal(getLead(load(), dropped.id)!.id, kept.id, "the old ID still finds the lead");
});

test("the owner's note is kept as written; unlinked records are counted for the registry's goal", () => {
  transact((s) => setNote(s, lead(), "low-balling, don't chase"));
  assert.equal(lead().note!.text, "low-balling, don't chase");
  transact((s) => { s.orders.push({ id: "SO-9990", buyer: "Somebody Unknown", country: "Peru", destination: "Callao", productId: "x", category: "hardwood", qtyT: 1, container: "20ft", incoterm: "FOB", priceUsdT: 1, dpPercent: 30, deadline: "2027-01-01", status: "confirmed", poStatus: "none" } as never); syncLeads(s); });
  const u = measure(load(), "unlinked_records", ["Lead registry"]);
  assert.ok((u.value ?? 0) >= 1 && u.status !== "ok");
});
