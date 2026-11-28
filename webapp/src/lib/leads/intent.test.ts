import "../content/test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import type { BuyerProfile } from "../types";
import { termsIn, ruleNeed, ub } from "./intent";
import { ruleRead, thinkThrough, readLines } from "./think";
import { assistReply } from "./assist";
import { aiConfig, type Transport } from "../ai/gateway";
import { load } from "../store";

// A made-up Turkish BBQ buyer shaped like a real case: a container enquiry, weeks of silence, then "Merhaba" and shorthand questions.
const msg = (from: "buyer" | "owner", t: string, text: string) => ({ from, t, text });
const buyer = (thread: ReturnType<typeof msg>[]): BuyerProfile => ({ id: "b-int", code: "B-900", country: "Turkey", firstSeen: thread[0].t, lastSeen: thread.at(-1)!.t, thread } as unknown as BuyerProfile);
const early = [msg("buyer", "2026-10-22T09:00:00.000Z", "3 adet 40 lık konteyner Türkiye mangal kömürü"), msg("owner", "2026-10-25T09:00:00.000Z", "Teşekkürler, fiyatımızı gönderdim.")];

test("trade shorthand is read: 6 gen = hexagon, demirhindi = tamarind, kül oranı = ash; Arabic and Turkish letters match", () => {
  assert.deepEqual(termsIn(["Demirhindi kömürü nü 6 gen fomda yapma şansımız var mı acaba"]).map((x) => x.split(" = ")[0]), ["6 gen / altıgen", "demirhindi"]);
  assert.ok(termsIn(["ما نسبة الرماد؟ هل الفحم مخلوط"]).some((x) => /ash content/.test(x)));
  assert.ok(ub(/\bşans\p{L}*/iu).test("yapma şansımız var mı"), "a word starting with ş");
  assert.equal(termsIn(["hello, the price please"]).length, 0);
});

test("a buyer back after weeks with only 'Merhaba': welcome back, ask if he needs help or decided; no recap, no questions", () => {
  const b = buyer([...early, msg("buyer", "2026-11-28T09:00:00.000Z", "Merhaba")]);
  const r = ruleRead(b, []);
  assert.match(r.need!.needs, /pick up the conversation again after 34 days/);
  assert.match(r.goal, /needs help or has decided to order. Do not repeat earlier quantities/);
  assert.deepEqual(r.ask, []);
  assert.ok(readLines(r).some((l) => l.startsWith("He needs:")));
});

test("'can tamarind be made in 6 gen?': he needs a hexagon BBQ briquette; hardwood is lump only, so name the two hexagonal products", () => {
  const b = buyer([...early, msg("buyer", "2026-11-28T09:30:00.000Z", "Demirhindi kömürü nü 6 gen fomda yapma şansımız var mı acaba")]);
  const r = ruleRead(b, []);
  assert.match(r.need!.needs, /shaped BBQ briquette/); assert.match(r.need!.closest!, /coconut shell BBQ briquette and as sawdust briquette/);
  assert.match(r.goal, /lump only.*Do not offer to check with the factory/);
  assert.ok(r.terms!.some((t) => t.startsWith("6 gen")));
  assert.equal(r.known.shape, "6 gen", "the shape is read from the shorthand");
});

test("'single raw material or mixed? ash?': a purity worry; say the main raw material, never 100% or the binder", () => {
  const b = buyer([...early, msg("buyer", "2026-11-28T10:00:00.000Z", "Hindistan cevizi olan tek hammadde ile mi yapılıyor karışık mı bir de kül oranı nedir")]);
  const r = ruleRead(b, []);
  assert.match(r.need!.needs, /not mixed with wood or fillers/); assert.match(r.need!.answer!, /Do not say 100% or pure, and do not describe the binder/);
});

test("the thinker refines the need, and the draft is told to answer it; the facts the draft may use say hardwood is lump only", async () => {
  const cfg = aiConfig({ AI_BASE_URL: "http://model.test/v1", AI_MODEL: "m" });
  const b = buyer([...early, msg("buyer", "2026-11-28T09:30:00.000Z", "Demirhindi kömürü nü 6 gen fomda yapma şansımız var mı acaba")]);
  let thinkerUser = "", thinkerSystem = "";
  const thinker: Transport = async (_c, _m, system, user) => { thinkerSystem = system; thinkerUser = user; return { text: JSON.stringify({ stance: "genuine, gathering details", evidence: ["asks for a hexagon"], goal: "Name the hexagonal products.", avoid: [], ask: [], asked: "tamarind in hexagon form", needs: "a long-burning hexagonal BBQ briquette", closest: "coconut shell BBQ briquette (hexagonal, hole in the middle)" }) }; };
  const r = await thinkThrough(b, [], { cfg, transport: thinker });
  assert.match(thinkerUser, /Trade terms in his words: 6 gen \/ altıgen = hexagon/); assert.match(thinkerUser, /Rules' reading of his need/);
  assert.match(thinkerSystem, /natural lump only \(cannot be pressed into shapes\)/);
  assert.equal(r.need!.needs, "a long-burning hexagonal BBQ briquette"); assert.equal(r.need!.byRules, false); assert.match(r.need!.answer!, /lump only/, "the rules' how-to-answer stays");
  let writerSystem = "";
  const writer: Transport = async (_c, _m, system) => { writerSystem = system; return { text: JSON.stringify({ lang: "Turkish", english: "Can tamarind be made in hexagon form?", draft: "Demirhindi kömürünü altıgen formda üretemiyoruz. Altıgen briketimiz iki çeşit: hindistan cevizi kabuğu mangal briketi ve talaş briketi.", meaning: "We cannot make tamarind in hexagon form. Our hexagonal briquette comes in two kinds: coconut shell BBQ briquette and sawdust briquette.", decide: [] }) }; };
  const a = await assistReply(b, load().settings, { cfg, transport: writer, read: r });
  assert.ok(a.ok, a.note);
  assert.match(writerSystem, /What he needs \(answer this, not only his words\)/); assert.match(writerSystem, /Do not end with offers or prompts/);
  assert.match(writerSystem, /The hexagonal briquette with a hole \(6 gen, altıgen\) comes in two products only/);
});
