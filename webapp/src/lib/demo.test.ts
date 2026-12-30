import "./content/test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { load, refresh, reset, transact } from "./store";
import { seedStore } from "./seed";
import { cleanStore, exampleSupplier, removeExamples } from "./demo";
import { DATA_DIR } from "./content/media";
import { rebuildBuyers } from "./agents/customer";
import { syncLeads } from "./agents/registry";
import { simulateInquiry } from "./office/ask";
import { proposeReminder } from "./sales/steps";
import { receivables } from "./agents/finance";
import { gmailLink, joinLetter, letterFor, plainCompany, splitLetter, tidyNames } from "./sales/letter";
import { outreachDraft } from "./agents/leads";
import { gradesOf } from "./suppliers";
import { PATCH as editSupplier, DELETE as dropSupplier } from "@/app/api/suppliers/[id]/route";
import { POST as addSupplier } from "@/app/api/suppliers/route";
import type { Lead } from "./types";

const real = () => { const s = seedStore(); rebuildBuyers(s); syncLeads(s); return s; };
test("the examples go with everything that hangs from them, the owner's own records stay", async () => {
  const s = real(); proposeReminder(s, receivables(s)[0]); await simulateInquiry(s); const mine = { ...s.orders[0], id: "SO-2404", buyer: "My Real Buyer" }; s.orders.push(mine); s.orders[1] = { ...s.orders[1], buyer: "Renamed By Owner" }; s.invoices.push({ id: "INV-2404-DP", orderId: "SO-2404", kind: "DP", amountUsd: 10, due: "2027-01-01", paid: false }); s.leads.push({ ...s.leads[0], id: "LD-x", source: "web search", companyName: "Real GmbH" }); s.channels[0].spendUsd = 777; rebuildBuyers(s); syncLeads(s);
  const c = removeExamples(s); assert.deepEqual(s.orders.map((o) => o.buyer).sort(), ["My Real Buyer", "Renamed By Owner"]); assert.ok(s.invoices.every((i) => ["SO-2404", "SO-2402"].includes(i.orderId))); assert.deepEqual(s.leads.map((l) => l.id), ["LD-x"]); assert.deepEqual(s.channels.map((x) => x.spendUsd), [777]); assert.ok(c.orders === 2 && c.leads === 6 && c.proposals >= 1 && c.inquiries === 1);
  assert.equal(s.proposals.length, 0); assert.ok(!Object.values(s.buyers!).some((b) => /Al Nour|BBQ Master/.test(b.name))); assert.ok(Object.values(s.buyers!).some((b) => b.name === "My Real Buyer")); assert.ok(!Object.values(s.leadRecords!).some((r) => /Al Nour|SAMPLE/i.test(r.name))); assert.ok(s.products.length && s.suppliers.length);
});

test("once, after the update: a copy is kept first; then it is never looked at again", () => {
  const file = process.env.DATA_FILE!, was = process.env.DEMO_DATA; delete process.env.DEMO_DATA;
  try {
    const s = real(); delete s.examples; fs.writeFileSync(file, JSON.stringify(s)); const x = refresh(); assert.equal(x.orders.length, 0); assert.equal(x.invoices.length, 0); assert.equal(x.examples, "removed"); assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).orders.length, 0);
    const copies = fs.readdirSync(path.join(DATA_DIR, "backups")).filter((f) => f.startsWith("before-examples")); assert.equal(copies.length, 1); assert.equal(JSON.parse(fs.readFileSync(path.join(DATA_DIR, "backups", copies[0]), "utf8")).orders.length, 3); assert.match(x.audit.at(-1)!.detail, /3 orders, 4 invoices/);
    transact((y) => { y.orders.push(seedStore().orders[0]); }); assert.equal(refresh().orders.length, 1, "what is there afterwards is the owner's"); fs.rmSync(file); assert.equal(refresh().orders.length, 0, "a new installation starts without a made-up business"); assert.equal(reset(true).orders.length, 3); assert.equal(refresh().orders.length, 3, "asked for on purpose: they stay"); assert.equal(reset().orders.length, 0);
  } finally { process.env.DEMO_DATA = was ?? "1"; reset(); }
});

test("a letter is a letter: subject and text apart, brackets out of the name, Gmail filled in", () => {
  assert.equal(plainCompany("Waldrand-Holzkohle (imprint: Waldrand Kaminholz)"), "Waldrand-Holzkohle"); assert.equal(plainCompany("Shisha World (UK) Ltd"), "Shisha World (UK) Ltd"); assert.equal(plainCompany("Al Fakher (brand of X)"), "Al Fakher"); assert.equal(plainCompany("(SAMPLE)"), "(SAMPLE)");
  const l = { id: "L1", companyName: "Kohle AG (imprint: Kohle Handels GmbH)", country: "Germany", type: "importer", notes: "", source: "web search", website: "kohle.example", outreach: [], flags: [], reasons: [] } as unknown as Lead, d = outreachDraft(l, 1), t = splitLetter(d)!; assert.ok(!d.includes("imprint")); assert.ok(!t.subject.startsWith("Subject")); assert.ok(!t.body.includes("Subject:")); assert.deepEqual(splitLetter(joinLetter("A  b", " text\n")), { subject: "A b", body: "text" });
  const form = letterFor(l, d)!; assert.equal(form.way, "form"); assert.match(form.ask!, /phone call/); assert.equal(form.href, "https://kohle.example/"); const uk = letterFor({ ...l, country: "United Kingdom", email: "a@kohle.example" }, d)!; assert.equal(uk.way, "gmail"); assert.equal(uk.ask, undefined); const u = new URL(uk.href!); assert.equal(u.searchParams.get("su"), t.subject); assert.equal(u.searchParams.get("body"), t.body); assert.equal(new URL(gmailLink("a@b.c", "s", "x".repeat(9000))).searchParams.get("body"), null);
  assert.equal(letterFor({ ...l, website: "javascript:alert(1)" }, d)!.way, "none"); assert.equal(letterFor(l, "no subject here"), null);
  const s = seedStore(); s.leads.push(l); s.proposals.push({ id: "P", agent: "Lead finder", title: `Outreach 1/3 to ${l.companyName}`, summary: "", detail: `Subject: For ${l.companyName}\n\nDear ${l.companyName}`, action: { type: "send_outreach", data: { leadId: "L1" } }, level: 2, status: "pending", createdAt: "" }); assert.equal(tidyNames(s), 1); assert.equal(s.proposals[0].detail, "Subject: For Kohle AG\n\nDear Kohle AG"); assert.equal(l.legalName, "Kohle Handels GmbH"); assert.equal(tidyNames(s), 0);
});

test("suppliers: everything can be changed, grades move with first choice and backup, wrong entries save nothing", async () => {
  reset(true); const at = (id: string) => ({ params: Promise.resolve({ id }) }), req = (b: unknown) => new Request("http://x/", { method: "POST", body: JSON.stringify(b) }), sup = (id: string) => load().suppliers.find((x) => x.id === id)!, grade = (id: string) => load().products.find((x) => x.id === id)!;
  assert.ok(exampleSupplier(sup("S-COCO"))); assert.equal((await editSupplier(req({ name: "PT Arang Jaya", region: "Semarang", contact: "Pak Budi", phone: "+62 811 000", email: "budi@arang.example", notes: "calls in the morning", capacityTPerMonth: 80, reliability: 0.95, paymentTerms: "50/50", categories: ["coconut", "bbq-coconut"], rest: "add" }), at("S-COCO"))).status, 200);
  const p = sup("S-COCO"); assert.equal(p.name, "PT Arang Jaya"); assert.equal(p.contact, "Pak Budi"); assert.equal(p.rest, "add"); assert.deepEqual(p.categories, ["coconut", "bbq-coconut"]); assert.ok(!exampleSupplier(p)); assert.ok(!load().audit.some((a) => a.detail.includes("Budi") || a.detail.includes("budi@")), "the person stays out of the log");
  for (const bad of [{ name: "x" }, { capacityTPerMonth: -1 }, { reliability: 7 }, { email: "nope" }, { categories: [] }, { name: "Sawdust charcoal supplier" }]) { const r = await editSupplier(req({ region: "Changed", ...bad }), at("S-COCO")); assert.ok(r.status >= 400); } assert.equal(sup("S-COCO").region, "Semarang", "a refused form changes nothing"); assert.equal((await editSupplier(req({}), at("nope"))).status, 404);
  const { id } = await (await addSupplier(req({ name: "CV Baru", categories: ["coconut"], grades: { "coco-premium": "first" } }))).json() as { id: string }; assert.equal(grade("coco-premium").supplierId, id); assert.equal(grade("coco-premium").backupSupplierId, "S-COCO2", "the backup stays"); assert.equal(gradesOf(load(), id)["coco-premium"], "first");
  await editSupplier(req({ grades: { "coco-premium": "first" } }), at("S-COCO2")); assert.equal(grade("coco-premium").supplierId, "S-COCO2"); assert.equal(grade("coco-premium").backupSupplierId, id, "the two change places"); assert.equal(sup(id).active, true);
  assert.equal((await dropSupplier(req({}), at("S-COCO"))).status, 400, "it has orders"); assert.match((await (await dropSupplier(req({}), at("S-SAW"))).json()).error, /bought only from this supplier/); assert.equal((await dropSupplier(req({}), at(id))).status, 200); assert.equal(grade("coco-premium").backupSupplierId, undefined); assert.equal(sup(id), undefined);
  assert.equal(cleanStore().orders.length, 0);
});
