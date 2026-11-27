import "../content/test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import { transact, load } from "../store";
import { decide } from "../governance";
import { editableText } from "../feedback-shared";
import { parseBl, checkBl, reviewBl, nameMatch } from "./blcheck";
import { measure } from "./goals";

// A made-up B/L draft in the usual forwarder layout, for the seed order SO-2402 (12 t, 20ft, FOB Hamburg, MV Baltic Star). No real party or number.
const GOOD = `BILL OF LADING
B/L No: TSTJKT0001234
Shipper:
PT KRAKA COAL INDONESIA
Consignee:
HOOKAH SUPPLY GMBH
HAMBURG, GERMANY
Notify Party: SAME AS CONSIGNEE
Vessel / Voy: MV BALTIC STAR / 045W
Port of Loading: TANJUNG PRIOK, JAKARTA, INDONESIA
Port of Discharge: HAMBURG, GERMANY
1 X 20' GP CONTAINER STC 1,200 BAGS
Container / Seal: TSTU1234565 / SL998877
Description of Goods: COCONUT SHELL CHARCOAL BRIQUETTES FOR SHISHA
HS CODE: 4402.20
Gross Weight: 12,360.00 KGS
Net Weight: 12,000.00 KGS
FREIGHT COLLECT
Shipped on Board: 15 DEC 2026
No. of Original B/L: THREE (3)`;

test("the rules read the usual B/L fields", () => {
  const f = parseBl(GOOD);
  assert.equal(f.blNo, "TSTJKT0001234"); assert.equal(f.consignee, "HOOKAH SUPPLY GMBH"); assert.equal(f.vessel, "MV BALTIC STAR"); assert.equal(f.voyage, "045W");
  assert.match(f.pol!, /PRIOK/); assert.match(f.pod!, /HAMBURG/);
  assert.deepEqual(f.containers, { count: 1, size: "20ft" }); assert.deepEqual(f.containerNos, ["TSTU1234565"]);
  assert.equal(f.grossKg, 12360); assert.equal(f.netKg, 12000); assert.equal(f.packages, 1200); assert.equal(f.hs, "440220");
  assert.equal(f.freight, "collect"); assert.equal(f.onBoard, "2026-12-15"); assert.equal(f.originals, 3);
  assert.equal(parseBl("Net weight: 12.000,00 kg").netKg, 12000, "European decimal comma");
  assert.equal(parseBl("Gross weight: 25.4 MT").grossKg, 25400);
  assert.ok(nameMatch("HOOKAH SUPPLY GMBH, HAMBURG", "Hookah Supply GmbH") === 1); assert.ok(nameMatch("ATLAS IMPORT LLC", "Hookah Supply GmbH") === 0);
});

test("a B/L that matches the order is proposed for acceptance; approving marks it done", () => {
  const o = { ...load().orders.find((x) => x.id === "SO-2402")!, deadline: "2026-12-31" };
  const f = checkBl(parseBl(GOOD), o, load().shipments[0]);
  assert.deepEqual(f.filter((x) => x.level === "wrong" || x.level === "missing"), [], JSON.stringify(f.filter((x) => x.level !== "ok")));
  transact((s) => { s.orders.find((x) => x.id === "SO-2402")!.deadline = "2026-12-31"; });
  const c = transact((s) => reviewBl(s, "SO-2402", GOOD));
  assert.equal(c.accept, true);
  const p = load().proposals.find((x) => x.id === c.proposalId)!;
  assert.equal(p.action.type, "bl_review"); assert.match(p.title, /matches SO-2402: accept it/); assert.equal(editableText(p), undefined, "nothing to edit on an acceptance");
  assert.ok(!load().shipments[0].docsDone.some((x) => /bill/i.test(x)), "not done before approval");
  transact((s) => decide(s, p.id, "approved"));
  const sh = load().shipments[0]; assert.ok(sh.docsDone.includes("Bill of lading")); assert.equal(sh.blNo, "TSTJKT0001234");
});

test("wrong fields become a correction request the owner can edit; a newer draft replaces it", () => {
  const bad = GOOD.replace("HOOKAH SUPPLY GMBH\nHAMBURG", "ATLAS IMPORT LLC\nHAMBURG").replace("Port of Discharge: HAMBURG, GERMANY", "Port of Discharge: ROTTERDAM, NETHERLANDS")
    .replace("HS CODE: 4402.20", "HS CODE: 4402.90").replace("Net Weight: 12,000.00 KGS", "Net Weight: 13,000.00 KGS").replace("FREIGHT COLLECT", "FREIGHT PREPAID").replace("MV BALTIC STAR", "MV OTHER SHIP");
  const c = transact((s) => reviewBl(s, "SO-2402", bad));
  assert.equal(c.accept, false);
  const wrong = c.findings.filter((x) => x.level === "wrong").map((x) => x.rule);
  for (const r of ["R1 Consignee", "R2 Port of discharge", "R4 Vessel", "R5 Weight", "R7 HS code", "R8 Freight"]) assert.ok(wrong.includes(r), `${r} in ${wrong}`);
  const p = load().proposals.find((x) => x.id === c.proposalId)!;
  assert.match(p.detail!, /please correct the following/); assert.match(p.detail!, /HS code should be 4402\.20/); assert.ok(editableText(p));
  assert.ok(!/1136|USD/.test(p.detail!), "no price in the request");
  const c2 = transact((s) => reviewBl(s, "SO-2402", bad));
  assert.equal(load().proposals.find((x) => x.id === c.proposalId)!.status, "rejected", "the older one is closed");
  transact((s) => decide(s, c2.proposalId!, "approved", "owner", { editedText: "Dear team, please fix the consignee and the port. Thanks" }));
  assert.match(load().audit.slice(-6).map((a) => a.detail).join(" "), /correction request/);
});

test("missing fields are said, not guessed; too little text is refused", () => {
  const f = checkBl(parseBl("Shipper: PT Kraka Coal Indonesia\nSomething else entirely, no fields at all here"), load().orders.find((x) => x.id === "SO-2402")!, load().shipments[0]);
  for (const r of ["R1 Consignee", "R2 Port of discharge", "R4 Vessel", "R5 Weight", "B/L number"]) assert.ok(f.some((x) => x.rule === r && x.level === "missing"), r);
  assert.throws(() => transact((s) => reviewBl(s, "SO-2402", "B/L No: 1")), /whole B\/L/);
  assert.throws(() => transact((s) => reviewBl(s, "SO-2401", GOOD)), /no shipment/);
  const m = measure(load(), "bl_checked", ["Documents agent"]); assert.ok(m.label);
});
