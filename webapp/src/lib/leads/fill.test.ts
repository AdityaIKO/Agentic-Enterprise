import "../content/test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import { load, transact, transactAsync, localDay } from "../store";
import { logLeadMessage } from "../agents/leadin";
import { fillDraft, figuresFor, BLANKS } from "./fill";
import type { Assist } from "./assist";

const draft = (): Assist => ({ ok: true, usedModel: true, draft: `FOB: ${BLANKS.fob} USD\nNavlun: ${BLANKS.freight} USD (${BLANKS.freightDate})\nMersin: ${BLANKS.cfr} USD\n[LOADING DATE]`, meaning: `FOB: ${BLANKS.fob} USD`, decide: [`${BLANKS.fob}: your price`, "[LOADING DATE]: when"] });

test("a drafted reply gets the owner's list price and freight quote, never an example price, a guessed grade or a stale freight figure", async () => {
  const r = await transactAsync((s) => logLeadMessage(s, "+90 532 700 1122", "Merhaba, platinum küp 26 mm, 40ft Mersin fiyat?")); assert.ok(r.kind === "inquiry"); if (r.kind !== "inquiry") return; const id = r.buyer.id, buyer = () => load().buyers![id];
  let a = fillDraft(load(), buyer(), draft()); assert.ok(a.draft!.includes(BLANKS.fob), "the shipped example price is never sent to a buyer"); assert.match(a.decide!.at(-1)!, /example price: set your real one/);
  transact((s) => { s.products.find((p) => p.id === "coco-platinum")!.listPriceUsdT = 1201; });
  a = fillDraft(load(), buyer(), draft()); assert.match(a.draft!, /FOB: 1,201 \(master box\) USD/); assert.match(a.meaning!, /1,201/); assert.ok(a.draft!.includes(BLANKS.freight), "no freight quote stored: left blank"); assert.match(a.decide!.at(-1)!, /\/rate/);
  assert.match(a.filled![0], /FOB USD 1,201\/t for Coconut shisha: Platinum, 10 kg master box \(your price sheet\)/); assert.ok(a.decide!.includes("[LOADING DATE]: when"), "what only he can say stays his");
  const day = (n: number) => localDay(new Date(Date.now() - n * 86400000));
  transact((s) => { s.freightRates = [{ id: "F1", lane: "Mersin", container: "40ft", usd: 2700, quotedOn: day(40), source: "owner" }]; }); assert.ok(fillDraft(load(), buyer(), draft()).draft!.includes(BLANKS.freight), "a 40-day-old quote is not used");
  transact((s) => { s.freightRates!.push({ id: "F2", lane: "Mersin", container: "40ft", usd: 2700, quotedOn: day(3), source: "owner" }); });
  a = fillDraft(load(), buyer(), draft()); assert.match(a.draft!, new RegExp(`Navlun: 100 USD \\(${day(3)}\\)\nMersin: 1,301 USD`)); assert.ok(a.draft!.includes("[LOADING DATE]"));
  await transactAsync((s) => logLeadMessage(s, "+90 532 700 1122", "Premium 40ft fiyatı da yazın lütfen")); assert.deepEqual(figuresFor(load(), buyer()), { why: "he asked about more than one grade" });
  const none: Assist = { ok: false, usedModel: false }; assert.equal(fillDraft(load(), buyer(), none), none);
});
