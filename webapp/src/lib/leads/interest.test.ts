import "../content/test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import { transactAsync, transact, load } from "../store";
import { parseRfq } from "../agents/rfq";
import { readOpener, makeOpener } from "./openers";
import { logLeadMessage } from "../agents/leadin";
import { addOwnerMessage } from "./conversation";
import { urgencyOf } from "./interest";

test("rules: Arabic and Turkish product words, BBQ coconut, negation, containers, Arabic digits, the premium/tamarind trap", () => {
  assert.equal(parseRfq("أرغب بمعرفة المزيد عن فحم الشيشة").category, "coconut");
  assert.equal(parseRfq("Hindistan cevizi kabuğu mangal kömürü").category, "bbq-coconut");
  assert.equal(parseRfq("Talaş Briket Kömür, Mersin limanı").category, "sawdust");
  assert.equal(parseRfq("send me pictures of premium tamarind and standard mixed").category, "hardwood");
  assert.equal(parseRfq("no we need natural charcoal from solid wood, we do not work with coconut shells").category, null);
  const two = parseRfq("Sert agac kömürü\nNargile kömürü"); assert.equal(two.category, "coconut"); assert.deepEqual(two.otherCategories, ["hardwood"]);
  const bbq = parseRfq("Mangal kömürü"); assert.equal(bbq.category, null); assert.equal(bbq.bbqUnspecified, true);
  assert.equal(parseRfq("٢٠ قدم").container, "20ft");
  assert.equal(parseRfq("حاوية عشرين قدم شحن علبنان").container, "20ft");
  assert.equal(parseRfq("Küp olacak 20 lik conteyner").container, "20ft");
  assert.equal(parseRfq("3 adet 40 lık konteyner Türkiye").container, "40ft");
  assert.equal(parseRfq("13,000 kg of 27 mm and 13,000 kg of 28 mm, total 26,000 kg").qtyT, 26);
  assert.equal(parseRfq("ميناء عدن اليمن").destination, "Aden");
  assert.equal(parseRfq("Tüm ürünler için teklif rica ediyorum").otherCategories?.length, 3, "all products: all four");
});

test("openers: ad openers give the ad's product; a form that lists every product does not", () => {
  assert.equal(readOpener("Merhaba! İthalatçıyım, hindistan cevizi kömürünüz hakkında bilgi almak istiyorum").opener?.id, "tr-coconut");
  const web = readOpener("Hi KrakaCoal, I'd like a quotation for coconut / hardwood / sawdust charcoal. Destination country: ___. Monthly volume: ___.");
  assert.equal(web.opener?.listsProducts, true); assert.equal(parseRfq(web.rest).category, null, "the listed products are the form's, not the buyer's");
  assert.equal(readOpener("Hello, we need 2 x 40ft hardwood").opener, null);
  const own = makeOpener("Assalamualaikum, saya tertarik dengan arang kayu Anda", "Indonesian hardwood ad", "hardwood", "meta-ad");
  assert.ok(typeof own !== "string"); assert.equal(readOpener("assalamualaikum saya tertarik dengan arang kayu anda!", [own as never]).opener?.label, "Indonesian hardwood ad");
  assert.equal(typeof makeOpener("short", "x", null, "meta-ad"), "string");
});

test("interest and urgency: an opener alone is none; specs with no price objection are very high; a price objection holds at high", async () => {
  const once = await transactAsync((s) => logLeadMessage(s, "+90 532 111 2233", "Merhaba! İthalatçıyım, hindistan cevizi kömürünüz hakkında bilgi almak istiyorum"));
  assert.ok(once.kind === "inquiry");
  if (once.kind !== "inquiry") return;
  assert.equal(load().buyers![once.buyer.id].interest?.level, "none");
  assert.equal(once.inquiry.parsed.category, "coconut"); assert.equal(once.inquiry.opener?.productFromOpener, true);
  assert.equal(urgencyOf(load().buyers![once.buyer.id], "none").urgency, "today", "the buyer wrote: answer today");

  const ph = "+963 944 555 666";
  await transactAsync((s) => logLeadMessage(s, ph, "We need coconut shell hookah charcoal, one 40ft container to Latakia, 27 mm cubes, ash max 2%, moisture max 5%, 1 kg boxes in 10 kg master cartons. Please quote."));
  const id = Object.values(load().buyers!).find((b) => b.phone && b.thread?.some((m) => /Latakia/.test(m.text)))!.id;
  assert.equal(load().buyers![id].interest?.level, "very high");
  assert.equal(urgencyOf(load().buyers![id], "very high").urgency, "now");
  await transactAsync((s) => logLeadMessage(s, ph, "Your price is too high"));
  assert.equal(load().buyers![id].interest?.level, "high", "open price objection");
  transact((s) => addOwnerMessage(s, s.buyers![id], "We can offer a better price for 2 containers."));
  const later = Date.now() + 3 * 86400000;
  assert.equal(urgencyOf(load().buyers![id], "high", later).urgency, "now", "no answer for 3 days after your message: follow up");
  transact((s) => { addOwnerMessage(s, s.buyers![id], "Following up."); addOwnerMessage(s, s.buyers![id], "Any update?"); });
  assert.equal(urgencyOf(load().buyers![id], "high", later).urgency, "none", "three of your messages unanswered: wait");
});

test("a BBQ buyer who names shisha only to compare ash is not counted as a shisha buyer", async () => {
  const ph = "+90 533 777 8899";
  await transactAsync((s) => logLeadMessage(s, ph, "Mangal kömürü arıyoruz, talaş briket ve sert odun, 40 lık konteyner"));
  const r = await transactAsync((s) => logLeadMessage(s, ph, "Nargile kömürü %2 kül bırakırken hindistan cevizi barbekü kömürü neden %8 kül bırakıyor? Fiyat nedir"));
  assert.ok(r.kind === "inquiry");
  if (r.kind !== "inquiry") return;
  assert.equal(r.inquiry.parsed.category, "bbq-coconut");
  assert.ok(!(r.inquiry.parsed.otherCategories ?? []).includes("coconut"));
  const yes = await transactAsync((s) => logLeadMessage(s, ph, "Evet, hindistan cevizi, premiyum kalite fiyat"));
  assert.ok(yes.kind === "inquiry" && yes.inquiry.parsed.category === "bbq-coconut", "coconut from a BBQ buyer is coconut BBQ");
  const fresh = await transactAsync((s) => logLeadMessage(s, "+90 533 777 0001", "Nargile, mangal ve şömine kömürü arıyoruz"));
  assert.ok(fresh.kind === "inquiry" && fresh.inquiry.parsed.category === "coconut", "a new buyer asking for shisha and BBQ keeps shisha");
});
