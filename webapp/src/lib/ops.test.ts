import "./content/test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { load, transact, transactAsync } from "./store";
import { normalisePhone, maskPhone, sealPhone, openPhone, phoneHash, makePasskey, checkPasskey } from "./contacts";
import { logLeadMessage, asksForGoods } from "./agents/leadin";
import { followUpCandidates } from "./agents/followup";

const RFQ = "Dear Sir, we are Hookah Supply GmbH in Hamburg. Please quote 1 x 20ft coconut shisha charcoal, CIF Hamburg, shipment before end of next month.";

test("contacts: numbers need a country code, are masked, sealed and matched without being readable", () => {
  assert.deepEqual(normalisePhone("+49 151 2345-6789"), { ok: true, digits: "4915123456789" });
  assert.deepEqual(normalisePhone("0049 (151) 23456789"), { ok: true, digits: "4915123456789" });
  assert.equal(normalisePhone("0812 3456 7890").ok, false, "a local number without country code is refused");
  assert.equal(normalisePhone("call me").ok, false); assert.equal(normalisePhone("+12 34").ok, false);
  assert.equal(maskPhone("4915123456789"), "+49 15•••••6789");
  const a = sealPhone("4915123456789"), b = sealPhone("4915123456789");
  assert.equal(a.hash, b.hash, "same number, same id"); assert.notEqual(a.enc, b.enc, "sealed with a fresh nonce each time");
  assert.equal(openPhone(a.enc), "4915123456789"); assert.equal(openPhone(a.enc.slice(0, -4) + "AAAA"), null, "tampering is detected");
  assert.notEqual(phoneHash("4915123456789"), phoneHash("4915123456780"));
  const k = makePasskey("secret-1"); assert.ok(checkPasskey("secret-1", k)); assert.ok(!checkPasskey("secret-2", k)); assert.ok(!checkPasskey("", k));
});

test("lead log: same number is the same buyer; a reply resets the follow-up clock; repeats are logged once; the number never lands in the data in plain text", async () => {
  assert.ok(asksForGoods(RFQ)); assert.ok(!asksForGoods("Thank you, we will discuss with our director and come back."));
  const r1 = await transactAsync((s) => logLeadMessage(s, "+49 151 2345 6789", RFQ));
  assert.equal(r1.kind, "inquiry"); if (r1.kind !== "inquiry") return;
  assert.ok(r1.isNew); assert.match(r1.buyer.id, /^b-p-/); assert.match(r1.buyer.code!, /^B-\d{3}$/); assert.equal(r1.buyer.phone?.masked, "+49 15•••••6789");
  const r2 = await transactAsync((s) => logLeadMessage(s, "+49 151 2345 6789", RFQ)); assert.equal(r2.kind, "duplicate");
  const r3 = await transactAsync((s) => logLeadMessage(s, "+4915123456789", "Thank you, we will discuss with our director and come back.")); assert.equal(r3.kind, "reply");
  const r4 = await transactAsync((s) => logLeadMessage(s, "0049 151 2345 6789", "Signed: Another Name Ltd. Please quote 2 x 40ft coconut charcoal to Hamburg."));
  assert.equal(r4.kind, "inquiry"); if (r4.kind === "inquiry") { assert.equal(r4.buyer.id, r1.buyer.id, "a different signature, same number, same buyer"); assert.ok(!r4.isNew); }
  const raw = fs.readFileSync(process.env.DATA_FILE!, "utf8");
  assert.ok(!raw.includes("4915123456789") && !raw.includes("151 2345 6789"), "the full number is not in the data file");
  assert.equal((await transactAsync((s) => logLeadMessage(s, "0151 2345 6789", RFQ))).kind, "error");

  // follow-up clock, without a logged conversation: quote approved 5 days ago -> nudge; a reply yesterday -> not yet
  const id = r1.buyer.id, day = (n: number) => new Date(Date.now() - n * 86400000).toISOString();
  transact((s) => { const b = s.buyers![id]; s.today = new Date().toISOString().slice(0, 10); b.stage = "quoted"; b.thread = []; b.deal = undefined; b.timeline = b.timeline.filter((x) => x.type !== "reply" && x.type !== "inquiry"); b.timeline.push({ t: day(6), type: "inquiry", note: "x" }, { t: day(5), type: "quote-decision", note: "quote approved" }); });
  assert.ok(followUpCandidates(load()).some((c) => c.buyer.id === id && c.kind === "quote_nudge"));
  transact((s) => { s.buyers![id].timeline.push({ t: day(1), type: "reply", note: "buyer replied" }); });
  assert.ok(!followUpCandidates(load()).some((c) => c.buyer.id === id), "a buyer who answered yesterday is not chased");
});

test("lead log: a buyer known only by name gets the number instead of a second profile, and the reply says so", async () => {
  const before = Object.values(load().buyers ?? {}).find((b) => b.name === "Hookah Supply GmbH" && !b.phone);
  assert.ok(before, "the demo data has a named buyer without a number");
  const r = await transactAsync((s) => logLeadMessage(s, "+49 170 1111 2222", "Dear Sir,\nPlease quote 1 x 20ft coconut shisha charcoal CIF Hamburg.\n\nBest regards,\nHookah Supply GmbH"));
  assert.equal(r.kind, "inquiry"); if (r.kind !== "inquiry") return;
  assert.equal(r.matchedByName, before!.code); assert.equal(r.buyer.code, before!.code); assert.ok(!r.isNew);
  assert.equal(Object.values(load().buyers!).filter((b) => b.name === "Hookah Supply GmbH").length, 1, "one profile, not two");
  assert.ok(load().audit.some((a) => a.event === "buyer.number_added"));
});
