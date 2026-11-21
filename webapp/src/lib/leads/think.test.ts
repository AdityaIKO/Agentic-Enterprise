import "../content/test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import { transactAsync, transact, load } from "../store";
import { logLeadMessage } from "../agents/leadin";
import { addOwnerMessage } from "./conversation";
import { inquiriesOf } from "./interest";
import { ruleRead, thinkThrough, orderNotSample } from "./think";
import { checkDraft } from "./playbook";
import { assistReply } from "./assist";
import type { AiConfig, Transport } from "../ai/gateway";

const say = async (ph: string, text: string, at: string) => { const r = await transactAsync((s) => logLeadMessage(s, ph, text, { at })); return r.kind === "error" || r.kind === "duplicate" ? "" : r.buyer.id; };
const me = (id: string, text: string, t: string) => transact((s) => addOwnerMessage(s, s.buyers![id], text, { t }));
const read = (id: string) => { const b = load().buyers![id]; return ruleRead(b, inquiriesOf(load(), b)); };

test("think first: the read follows a back-and-forth with a low-ball claim (Turkey 2399 shape)", async () => {
  const ph = "+90 532 999 2399";
  let id = await say(ph, "Merhaba! İthalatçıyım, hindistan cevizi kömürünüz hakkında bilgi almak istiyorum", "2026-11-19T19:52:00Z");
  assert.equal(read(id).stance, "browsing");
  me(id, "Hindistan cevizi kabuğundan nargile kömürü mü arıyorsunuz?", "2026-11-20T10:08:00Z");
  id = await say(ph, "26 ton\nTürkiye\nMersin port", "2026-11-20T10:49:00Z");
  id = await say(ph, "Cube\n26 mm\n1 er kğ kutu\nCif mersin", "2026-11-20T11:53:00Z");
  let r = read(id);
  assert.equal(r.stance, "genuine, gathering details"); assert.deepEqual(r.missing, ["grade"]); assert.equal(r.known.shape, "Cube");
  me(id, "Medium / Premium / Platinum CIF Mersin totals", "2026-11-20T11:58:00Z");
  id = await say(ph, "Price high", "2026-11-20T12:50:00Z");
  assert.equal(read(id).stance, "price discovery");
  id = await say(ph, "Bana 3 kalite arasındaki farkları söyleyin", "2026-11-20T13:18:00Z");
  r = read(id); assert.equal(r.stance, "testing quality", "the latest move leads"); assert.ok(r.avoid.some((x) => /no discount/.test(x)), "but the earlier pushback is remembered");
  id = await say(ph, "Fiyatlar çok yüksek\nBen Türkiye de hazır ürünü 1300 usd ye alıyorum", "2026-11-21T11:35:00Z");
  r = read(id); assert.equal(r.stance, "anchoring low"); assert.ok(r.avoid.includes("no sample offer in this message")); assert.match(r.ask[0], /origin/);
  id = await say(ph, "Kefo\nEndonezya\n% 2.4 kül", "2026-11-21T12:03:00Z");
  r = read(id); assert.doesNotMatch(r.ask[0], /origin|ash/, "what he answered is not asked again"); assert.match(r.goal, /like with like/);
  assert.ok(r.ask.join(" ").split("?").length - 1 <= 2, "two questions at most");
});

test("order, not sample: sample requests stay apart from the order specs (Turkey 7525 shape)", async () => {
  const ph = "+90 532 999 7525";
  let id = await say(ph, "Merhaba! Bunun hakkında daha faza bilgi alabilir miyim?", "2026-11-21T11:16:00Z");
  id = await say(ph, "Nunune tarzında urun lazim\nAyda 3 konteynir alim\nTuekiye ozbekistana\nFiyat nedir", "2026-11-21T11:17:30Z");
  id = await say(ph, "Isteriz\n25 milim 26 milim\nKararma oluyor mu", "2026-11-21T12:05:00Z");
  id = await say(ph, "Turk firmasimisiniz\nPremium ve platiunm seklinde 1 kiloluk herbirinden 2 ser kilo yollayabilirsiniz", "2026-11-21T12:22:00Z");
  const r = read(id);
  assert.equal(r.known.grade, undefined, "Premium and Platinum were asked for the sample, not chosen for the order");
  assert.match(r.sample?.grades ?? "", /Premium/i);
  assert.equal(r.known.size, "25 milim, 26 milim"); assert.match(r.known.volume ?? "", /3 container\(s\) a month/); assert.equal(r.known.port, "Uzbekistan");
  assert.ok(r.ask.every((q) => /for the order/.test(q) && !/sample/i.test(q)), r.ask.join(" | "));
  // the mistake from the chat: asked to get shape and size, the draft asked about the sample
  assert.match(orderNotSample("Ask him which shape and size he wants"), /ORDER, not the sample/);
  assert.equal(orderNotSample("Ask which size he wants for the sample"), "Ask which size he wants for the sample");
  const bad = checkDraft("Numune için hangi şekil ve boyutu istersiniz?", { buyerText: "", ownerText: "ask shape and size" });
  assert.ok(bad.block.some((x) => /sample's shape/.test(x)));
  assert.equal(checkDraft("Siparişiniz için hangi şekil ve boyutu istersiniz?", { buyerText: "", ownerText: "ask shape and size" }).block.length, 0);
  assert.equal(checkDraft("Numune için hangi boyutu istersiniz?", { buyerText: "", ownerText: "ask the sample size" }).block.length, 0, "allowed when the owner says sample");
});

test("the thinker model refines the read but cannot drop the order/sample rule; the draft follows the read", async () => {
  const id = Object.values(load().buyers!).find((b) => b.thread?.some((m) => /1300 usd/.test(m.text)))!.id, b = load().buyers![id];
  const CFG: AiConfig = { baseUrl: "http://x", apiKey: "", model: "m", reviewModel: "m", priceInPerM: 0, priceOutPerM: 0, timeoutMs: 1000, roles: { thinker: { model: "deep", baseUrl: "http://x", apiKey: "", priceInPerM: 0, priceOutPerM: 0 } } };
  const seen: { model: string; system: string }[] = [];
  const tr: Transport = async (_c, model, system) => { seen.push({ model, system });
    return { text: model === "deep" ? JSON.stringify({ stance: "anchoring low", evidence: ["\"1300 usd\" with no document"], goal: "Hold the price and ask for his real target.", avoid: ["no discount"], ask: ["What size and shape do you want for the sample?", "What is your target price per ton?"] })
      : JSON.stringify({ lang: "Turkish", english: "x", draft: "Anlıyorum. Hedef fiyatınız ton başına nedir?", meaning: "I understand. What is your target price per ton?", decide: [] }) }; };
  const r = await thinkThrough(b, inquiriesOf(load(), b), { cfg: CFG, transport: tr });
  assert.equal(r.byModel, true); assert.equal(seen[0].model, "deep", "the thinker role does the thinking");
  assert.ok(!r.ask.some((q) => /sample/i.test(q)), "a question about the sample's size is dropped");
  const a = await assistReply(b, load().settings, { cfg: CFG, transport: tr, read: r });
  assert.ok(a.ok); assert.match(seen.at(-1)!.system, /Read of the conversation, done before this draft/); assert.match(seen.at(-1)!.system, /anchoring low/);
});
