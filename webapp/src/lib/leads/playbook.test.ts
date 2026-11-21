import "../content/test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import { transactAsync, transact, load } from "../store";
import { logLeadMessage } from "../agents/leadin";
import { addOwnerMessage, signalsOf } from "./conversation";
import { inquiriesOf, urgencyOf } from "./interest";
import { situationsFor, checkDraft, SPECS } from "./playbook";
import { vet } from "./assist";
import { readOpener } from "./openers";

const ids = (t: string) => signalsOf(t).map((r) => r.id);

test("signals from real Turkish conversations", () => {
  assert.deepEqual(ids("Fiyatlar çok yüksek\nBen Türkiye de hazır ürünü 1300 usd ye alıyorum").sort(), ["lowball", "too_expensive"]);
  assert.ok(ids("Ben Türkiye de hazır ürünü 1300 usd ye alıyorum").includes("lowball"));
  assert.deepEqual(ids("Sonra çıplak fiyatlarını gör"), [], "\"then\" is not \"later\"");
  assert.ok(ids("Turk firmasimisiniz").includes("trust"));
  assert.ok(ids("Fob versen ne olacak").includes("landed"));
  assert.ok(ids("Bana 3 kalite arasındaki farkları söyleyin").includes("quality"));
  assert.ok(ids("Kararma oluyor mu").includes("quality"));
  assert.ok(ids("Nunune tarzında urun lazim").includes("sample"));
  assert.ok(ids("Bilgi vereceğim.").includes("will_reply"));
  assert.equal(readOpener("Merhaba! İthalatçıyım, hindistan c... istiyorum").opener?.id, "tr-coconut", "a cut-off preview still matches");
  assert.ok(ids("وكان يحسبلي الطن الواحد واصل لحد مستودعي ب٢٤.٥$").includes("lowball"));
});

test("playbook: the situation in the latest message, and interest held at high by a low-ball claim", async () => {
  const ph = "+90 532 444 5566";
  await transactAsync((s) => logLeadMessage(s, ph, "26 ton, Türkiye, Mersin port, cube 26 mm, 1 kg kutu, CIF Mersin, premium"));
  const r = await transactAsync((s) => logLeadMessage(s, ph, "Fiyatlar çok yüksek. Ben Türkiye de hazır ürünü 1300 usd ye alıyorum"));
  const b = load().buyers![r.kind === "error" || r.kind === "duplicate" ? "" : r.buyer.id];
  const sit = situationsFor(b, inquiriesOf(load(), b));
  assert.ok(sit.includes("lowball"), sit.join(","));
  assert.equal(b.interest?.level, "high");
  assert.ok(b.interest?.reasons.some((x) => /lower price elsewhere/.test(x)));
  transact((s) => addOwnerMessage(s, s.buyers![b.id], "Ürünün menşei, kül oranı ve boyutu nedir?"));
  assert.deepEqual(situationsFor(load().buyers![b.id], [], Date.now() + 30 * 3600000), ["silent"]);
  const w = await transactAsync((s) => logLeadMessage(s, "+90 532 444 7788", "Bilgi vereceğim."));
  const wb = load().buyers![w.kind === "error" || w.kind === "duplicate" ? "" : w.buyer.id];
  transact((s) => addOwnerMessage(s, s.buyers![wb.id], "Tamam, teşekkürler."));
  const u = urgencyOf(load().buyers![wb.id], "medium", Date.now() + 26 * 3600000);
  assert.notEqual(u.urgency, "now"); assert.match(u.why, /will get back/);
});

test("draft checks follow the owner's rules", () => {
  const facts = { floors: { Platinum: { master: 1000, inner: 1100 } } };
  assert.ok(checkDraft("Platinum: 950 USD (10 kg ana koli)", { buyerText: "", facts }).block.some((x) => /floor/.test(x)));
  assert.equal(checkDraft("Platinum: 1.000 USD (10 kg ana koli) / 1.100 USD (1 kg iç kutulu)", { buyerText: "", facts }).block.length, 0);
  assert.ok(checkDraft("Platinum: 1.000 USD (10 kg) / 1.050 USD (1 kg iç kutulu)", { buyerText: "", facts }).block.some((x) => /inner box/.test(x)));
  assert.ok(checkDraft("CIF price includes freight and marine insurance.", { buyerText: "" }).block.length);
  assert.ok(checkDraft("We send it with a traveler to Istanbul.", { buyerText: "" }).block.length);
  assert.ok(checkDraft("Their supplier mixes in cheap wood, that is why it is cheap.", { buyerText: "" }).block.length);
  assert.equal(checkDraft("Hardwood types can be mixed in the same container, but each product needs their own container. Standard karışık sert odun is our cheapest.", { buyerText: "" }).block.length, 0);
  assert.ok(checkDraft("Which grade? Which size? Which port?", { buyerText: "" }).warn.some((x) => /questions/.test(x)));
  assert.equal(checkDraft("Premium — the most ordered grade", { buyerText: "" }).fixed, "Premium, the most ordered grade");
  assert.ok(checkDraft("Merhaba, numune için ne düşünürsünüz?", { buyerText: "", followUpRightAway: true }).warn.some((x) => /greeting/.test(x)));
  const out = { lang: "Turkish", english: "x", draft: "Platinum: kül %1,8 - 2, yanma süresi 3 saat.", meaning: "x", decide: [] };
  assert.deepEqual(vet(out, "", "", load().settings), [], "catalogue specs may be quoted");
  assert.ok(SPECS.every((x) => !/usd|\$/i.test(x)), "no prices in the code");
});
