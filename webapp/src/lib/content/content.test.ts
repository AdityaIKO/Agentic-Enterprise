import { TEST_DIR } from "./test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { seedStore } from "../seed";
import { tierOf } from "../tiers";
import { claimsCheck } from "../agents/marketing";
import { LANGS, PLATFORMS, platformById, type PlatformId } from "../agents/content";
import { LINES, lineProduct, lineProducts, lineOfProduct } from "./lines";
import { quality, refusedType, kindOf, dhash, hamming, duplicateOf, usable, LIMITS } from "./assets";
import { analyseTopics, makeBrief, ANGLES, contentSettings } from "./plan";
import { planEdit, applyFeedback, STYLE, videoSeconds } from "./edit";
import { layout } from "./overlay";
import { byHandTags, dayTexts, fullCaption, caption, captionFor, hooksFor, facts, slopIn, videoText, YOUTUBE_TEXT } from "./copy";
import { NOT_ON_TIKTOK } from "./phrases";
import { editorReview, assetReview, complianceReview, marketingReview, supervise } from "./review";
import { crc32, zip } from "./zip";
import type { ContentAsset, ContentDay, Render, Version } from "./types";
import type { Store } from "../types";

const A = (id: string, shot: ContentAsset["shot"], kind: ContentAsset["kind"] = "video", o: Partial<ContentAsset> = {}): ContentAsset => ({ id, kind, file: `assets/${id}`, original: `${id}.${kind === "image" ? "jpg" : "mp4"}`, bytes: 1, sha256: id, line: "coconut", shot, note: "", rights: true, uploadedAt: "2026-01-01T00:00:00Z", source: "upload", quality: { flags: [], level: "good", sharpness: 40, brightness: 110 }, used: [], duration: kind === "video" ? 8 : kind === "music" ? 60 : undefined, w: 1080, h: 1920, ...o });
const LIB = (): ContentAsset[] => [A("e1", "ember"), A("p1", "product"), A("b1", "burn-test"), A("p2", "product", "image", { w: 1920, h: 1280 }), A("k1", "packing", "image"), A("l1", "loading"), A("m1", "other", "music", { line: "all" })];
const store = (): Store => { const s = seedStore(); s.contentAssets = LIB(); s.inquiries = []; return s; };

test("content lines: six lines, specs as ranges from the stored grades, no prices, hardwood variety named", () => {
  const s = seedStore(), ps = lineProducts(s.products);
  assert.deepEqual(LINES.map((l) => l.id), ["coconut", "coconut-bbq", "sawdust", "halaban", "tamarind", "mixed"]);
  assert.equal(lineProduct("coconut", s.products).spec, "Ash 1.8-3%, burn 2-3 h");
  assert.equal(lineProduct("sawdust", s.products).spec, "Up to 30 cm");
  for (const p of ps) { assert.equal(p.listPriceUsdT, 0); assert.equal(p.supplierPriceUsdT, 0); }
  assert.match(caption(lineProduct("halaban", s.products), "en", platformById("linkedin")), /Hardwood lump charcoal \(Halaban\): burn time 5–8 h, 6,800–7,700 kcal per kg, piece size 5–10 cm\./);
  assert.ok(!/Grade/.test(caption(lineProduct("sawdust", s.products), "en", platformById("ig-feed"))));
  for (const p of s.products) assert.ok(lineOfProduct(p.id), `${p.id} has a line`);
});

test("asset manager: quality thresholds, refused types, look-alike hash, duplicates and what the editor may use", () => {
  assert.equal(quality({ kind: "image", w: 1920, h: 1080, sharpness: 30, brightness: 120, rights: true }).level, "good");
  assert.deepEqual(quality({ kind: "image", w: 1280, h: 960, sharpness: 30, brightness: 120, rights: true }).level, "warn");
  assert.equal(quality({ kind: "image", w: 640, h: 360, sharpness: 30, brightness: 120, rights: true }).level, "bad");
  assert.equal(quality({ kind: "video", w: 848, h: 480, duration: 20, sharpness: 30, brightness: 120, rights: true }).level, "warn", "phone footage at 480p is used, framed, with a warning");
  assert.equal(quality({ kind: "image", w: 1920, h: 1080, sharpness: LIMITS.blurry - 1, brightness: 120, rights: true }).level, "bad");
  assert.deepEqual(quality({ kind: "image", w: 1920, h: 1080, sharpness: 30, brightness: 20, rights: true }).flags, ["Very dark"]);
  assert.equal(quality({ kind: "video", w: 1080, h: 1920, duration: 0.6, sharpness: 30, brightness: 120, rights: true }).level, "bad");
  assert.equal(quality({ kind: "image", w: 1920, h: 1080, sharpness: 30, brightness: 120, rights: false }).level, "bad");
  assert.match(refusedType("IMG_0001.HEIC"), /Most Compatible/); assert.equal(kindOf("a.MOV"), "video"); assert.equal(kindOf("x.gif"), null);
  const grad = Array.from({ length: 72 }, (_, i) => i % 9), flat = Array.from({ length: 72 }, () => 5);
  assert.equal(dhash(grad), "ffffffffffffffff"); assert.equal(dhash(flat), "0000000000000000"); assert.equal(hamming("ffffffffffffffff", "0000000000000000"), 64); assert.equal(hamming("f0", "f1"), 1);
  const lib = [A("x", "product", "image", { sha256: "aa", dhash: "ffffffffffffff00" })];
  assert.equal(duplicateOf({ sha256: "aa", kind: "image" }, lib)?.exact, true);
  assert.equal(duplicateOf({ sha256: "bb", dhash: "ffffffffffffff0f", kind: "image" }, lib)?.exact, false);
  assert.equal(duplicateOf({ sha256: "bb", dhash: "0000000000000000", kind: "image" }, lib), null);
  const u = usable([A("ok", "product"), A("bad", "product", "video", { quality: { flags: ["Blurry"], level: "bad" } }), A("nor", "product", "video", { rights: false }), A("arc", "product", "video", { archived: true }), A("other", "product", "video", { line: "sawdust" }), A("warn", "product", "video", { quality: { flags: ["A little soft"], level: "warn" } })], { line: "coconut" });
  assert.deepEqual(u.map((a) => a.id), ["ok", "warn"], "good before warn; bad, no rights, archived and other lines excluded");
});

test("topic analysis: buying window, rotation, recent inquiries and missing footage move the score; the brief explains why", () => {
  const s = store(), date = "2027-01-12";
  const top = analyseTopics(s, date)[0]; assert.equal(top.line, "coconut", "coconut is in its buying window and has footage");
  assert.ok(top.why.some((w) => /buying window/.test(w))); assert.ok(top.why.some((w) => /Enough footage/.test(w)));
  const noWindow = { ...s, settings: { ...s.settings, content: { ...contentSettings(s), seasons: [] } } } as Store;
  const lines = analyseTopics(noWindow, date).map((c) => c.line);
  assert.ok(analyseTopics(noWindow, date).filter((c) => c.line === "sawdust").every((c) => c.why.includes("No usable photos or clips for this line yet")));
  void lines;
  const yesterday = makeBrief(s, "2027-01-11", "2027-01-11T00:00:00Z", { line: "coconut", angle: "burn" }); yesterday.status = "done"; s.contentDays = [yesterday];
  const again = analyseTopics(s, date).find((c) => c.line === "coconut" && c.angle === "burn")!, other = analyseTopics(s, date).find((c) => c.line === "coconut" && c.angle === "close-up")!;
  assert.ok(again.score < other.score, "yesterday's angle drops"); assert.ok(again.why.some((w) => /used 1 day/.test(w)));
  const sat = makeBrief(s, "2027-01-16", "x"), mon = makeBrief(s, "2027-01-18", "x");
  for (const d of [sat, mon]) assert.ok(d.platforms.some((p) => p.platform === "linkedin"), "every channel every day, also on Saturday");
  assert.deepEqual(mon.platforms.map((p) => p.time), [...mon.platforms.map((p) => p.time)].sort());
  const b = makeBrief(s, date, "x", { line: "coconut", angle: "burn" }); assert.deepEqual(b.langs, ["en", "ar", "tr", "de"]); assert.deepEqual(b.needs.map((n) => [n.shot, n.min, n.have]), [["ember", 2, 2], ["product", 1, 2]]);
});

test("on-screen words: a buyer's question or a number from the spec, answered next; no prices, no unverified claim, no advertising phrase, in every language", () => {
  const s = seedStore();
  for (const l of LINES) for (const a of ANGLES) for (const { id: lang } of LANGS) for (const date of ["2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"]) {
    const p = lineProduct(l.id, s.products), t = dayTexts(a.id, p, lang, date), all = [t.hook, t.kicker, ...t.statements.flat(), ...t.facts.flat(), t.ask, t.reply];
    for (const x of all) { assert.ok(x.length > 0); assert.ok(!/undefined|\{n\}/.test(x), x); assert.ok(!/(usd|\$|€|idr)\s?\d/i.test(x), x); assert.ok(claimsCheck(x, s.settings).ok, `${l.id} ${a.id} ${lang}: ${x}`); assert.equal(slopIn(x), null, x); }
    assert.ok(t.statements.length >= 2, `${l.id} ${a.id}: enough to say after the opening`);
  }
  const coco = lineProduct("coconut", s.products);
  assert.deepEqual(facts(coco), { ash: "1.8–3", burn: "2–3", energy: undefined, size: undefined, length: undefined, ashMax: "3", burnMax: "3", lengthMax: undefined });
  assert.deepEqual(hooksFor("burn", lineProduct("sawdust", s.products)), ["from"], "no burn time in the spec: the question is not asked");
  const t = dayTexts("burn", coco, "en", "2026-12-24"); assert.equal(t.hook, "How long does it burn?"); assert.deepEqual(t.statements[0], ["2–3 h", "burn time"], "the first thing after the question is its answer");
  assert.notEqual(dayTexts("burn", coco, "en", "2026-12-25").hook, t.hook, "another opening line the next day"); assert.notEqual(dayTexts("burn", coco, "en", "2026-12-24", 1).hook, t.hook, "and when the owner asks for other words");
  assert.ok(captionFor(coco, "en", platformById("ig-feed"), { angle: "burn", date: "2026-12-24" }).startsWith("How long does it burn?"), "the caption opens like the picture");
  for (const bad of ["Unlock premium quality charcoal!", "Fire 🔥 charcoal", "The ultimate charcoal"]) assert.ok(slopIn(bad), bad);
});

test("editor: lengths within each platform's limits, 2-second hook, end card, no clip twice in a row while others exist, text on few shots", () => {
  const s = store(), p = lineProduct("coconut", s.products), day = makeBrief(s, "2027-01-12", "x", { line: "coconut", angle: "burn" });
  for (const pl of PLATFORMS.filter((x) => x.kind === "video")) for (const v of ["A", "B"] as const) {
    const e = planEdit(day, p, pl.id, v, s.contentAssets!), shots = e.slots.filter((x) => x.role !== "end");
    assert.ok(e.seconds >= (pl.secMin ?? 0) && e.seconds <= (pl.secMax ?? 99), `${pl.id} ${v}: ${e.seconds}`);
    assert.equal(e.slots[0].role, "hook"); assert.ok(e.slots[0].dur <= STYLE.hookSec); assert.ok(["e1", "b1"].includes(e.slots[0].assetId!), `${pl.id} ${v} opens on burning footage`);
    const end = e.slots.at(-1)!; assert.equal(end.role, "end"); assert.ok(end.dur >= STYLE.endSec && !!end.assetId, "ends on the product with the website"); assert.equal(end.text[1], "krakacoal.com");
    shots.forEach((x, i) => { if (i) assert.notEqual(x.assetId, shots[i - 1].assetId, `${pl.id} ${v} repeats ${x.assetId}`); });
    assert.ok(shots.slice(1).every((x) => !x.text.length || x.panel), "words after the opening stand beside the footage, not on it"); assert.ok(shots.every((x) => x.role !== ("card" as string)), "no text slides");
    assert.equal(e.musicId, undefined, "videos are silent");
  }
  const a = planEdit(day, p, "ig-reel", "A", s.contentAssets!), b = planEdit(day, p, "ig-reel", "B", s.contentAssets!);
  assert.notEqual(a.slots[0].assetId, b.slots[0].assetId, "version B opens on another shot");
  assert.equal(planEdit({ ...day, params: { ...day.params, music: false } }, p, "ig-reel", "A", s.contentAssets!).musicId, undefined);
  const img = planEdit(day, p, "ig-feed", "A", s.contentAssets!); assert.equal(img.kind, "image"); assert.ok(["e1", "b1"].includes(img.slots[0].assetId!), "no photo burns: a moment of a clip that does");
  assert.equal(planEdit(day, p, "ig-feed", "A", [...s.contentAssets!, A("glow", "ember", "image")]).slots[0].assetId, "glow", "a photo that shows it comes before a clip");
  const few = planEdit(day, p, "yt-video", "A", [A("only", "ember", "video", { duration: 3 })]); assert.ok(few.seconds < videoSeconds("yt-video", 15), "out of footage: shorter, never a repeat of the same frames");
  const av = planEdit({ ...day, params: { ...day.params, avoid: ["e1"] } }, p, "ig-reel", "A", s.contentAssets!); assert.ok(av.slots.every((x) => x.assetId !== "e1"));
});

test("layouts: every word inside the safe zone, readable size, no line overflow, clear of the brand mark, on every platform, in every language and layout", () => {
  const s = store(), logo = { uri: "", ratio: 1, own: false };
  for (const line of LINES) for (const { id: lang } of LANGS) for (const angle of ANGLES) {
    const p = lineProduct(line.id, s.products), day = { ...makeBrief(s, "2027-01-12", "x", { line: line.id, angle: angle.id }), screenLang: lang };
    for (const pl of PLATFORMS) for (const style of ["soft", "box"] as const) { const plan = planEdit({ ...day, params: { ...day.params, look: style } }, p, pl.id, "A", s.contentAssets!); assert.equal(plan.look, style === "soft" ? "soft" : undefined);
      for (const sl of plan.slots) for (const look of plan.kind === "image" ? (["panel", "paper", "photo"] as const) : [undefined]) {
        const L = layout(plan, look ? { ...sl, layout: look } : sl, { logo }), at = `${style} ${line.id} ${lang} ${angle.id} ${pl.id} ${sl.role} ${look ?? ""}`;
        for (const b of L.boxes) {
          assert.ok(b.y >= pl.safeTop - 2 && b.y + b.h <= pl.h - pl.safeBottom + 2, `${at}: ${b.y}+${b.h}`); assert.ok(b.x >= 0 && b.x + b.w <= pl.w - (pl.safeRight ?? 0) + 2 && b.lines <= b.maxLines, `${at}: x ${b.x} w ${b.w} lines ${b.lines}/${b.maxLines}`);
          assert.ok(b.size >= STYLE.minText * Math.min(pl.w, pl.h) / 1080, `${at}: size ${b.size}`);
          const m = L.logo!; assert.ok(!(b.x < m.x + m.w && b.x + b.w > m.x && b.y < m.y + m.h && b.y + b.h > m.y), `${at}: words on the brand mark`);
        }
        assert.ok(L.photo.w > 0 && L.photo.x + L.photo.w <= pl.w && L.photo.y + L.photo.h <= pl.h && L.photo.h >= pl.h * 0.3, `${at}: photo ${JSON.stringify(L.photo)}`);
        if (plan.kind === "video") assert.ok([L.photo.x, L.photo.y, L.photo.w, L.photo.h].every((n) => n % 2 === 0), `${at}: video areas are even`);
      }
    }
  }
  const ar = planEdit({ ...makeBrief(s, "2027-01-12", "x"), screenLang: "ar" }, lineProduct("coconut", s.products), "ig-reel", "A", s.contentAssets!); assert.match(layout(ar, ar.slots[0]).front, /direction="rtl"/);
});

test("pictures of one day: another photo per platform, and another layout the next day", () => {
  const s = store(), p = lineProduct("coconut", s.products), lib = ["p1", "p2", "p3", "p4"].map((id) => A(id, "product", "image", { w: 1500, h: 1600 })), day = makeBrief(s, "2027-01-12", "x", { line: "coconut", angle: "close-up" });
  const used = (["ig-feed", "wa-status", "fb-feed", "linkedin"] as const).map((x) => planEdit(day, p, x, "A", lib).slots[0]); assert.equal(new Set(used.map((x) => x.assetId)).size, 4);
  const looks = (style: "soft" | "box") => [0, 1, 2].map((d) => planEdit({ ...day, date: `2027-01-1${2 + d}`, params: { ...day.params, look: style } }, p, "ig-feed", "A", lib).slots[0].layout); assert.equal(new Set(looks("box")).size, 3); assert.deepEqual([...new Set(looks("soft"))].sort(), ["panel", "photo"], "the feed shows full pictures; the light page is for LinkedIn");
  const mixed = [A("box", "loading", "image", { line: "all", w: 1500, h: 1600 }), A("fire", "ember", "image", { w: 1500, h: 1600 }), A("cube", "product", "image", { w: 1500, h: 1600 })];
  for (let d = 10; d < 18; d++) { const q = { ...makeBrief(s, `2027-01-${d}`, "x", { line: "coconut", angle: "question" }) }, sl = planEdit(q, p, "ig-feed", "A", mixed).slots[0], money = /order|ship/.test(sl.text[0]); assert.equal(sl.assetId === "box", money, `"${sl.text[0]}" beside ${sl.assetId}`); }
  const own = { footage: { ids: ["fire", "box", "cube"], mode: "only" as const, by: "owner", at: "" } }, one = { ...makeBrief(s, "2027-01-12", "x", { line: "coconut", angle: "packing" }), ...own }; for (const x of ["ig-feed", "fb-feed", "linkedin", "wa-status"] as const) assert.equal(planEdit(one, p, x, "A", mixed).slots[0].assetId, "box", "words about a container stand beside the container, also among the owner's own picks");
  assert.equal(planEdit({ ...day, date: "2027-01-12" }, p, "wa-status", "A", [A("low", "product", "image", { w: 600, h: 700 })]).slots[0].layout, "panel", "a small photo is not blown up to a full picture");
});

test("owner feedback becomes edit settings where possible (English and Indonesian); anything else is reported as not understood", () => {
  const base = { pace: 1, brightness: 0, textScale: 1, music: true };
  const a = applyFeedback(base, "Make it shorter and brighter, no music"); assert.deepEqual(a.understood, ["faster cuts", "brighter", "no music, silent"]); assert.equal(a.params.pace, 1.2); assert.equal(a.params.brightness, 0.05); assert.equal(a.params.music, false);
  const b = applyFeedback(base, "lebih terang, ganti pembuka"); assert.deepEqual(b.understood, ["brighter", "different opening shot"]);
  const c = applyFeedback(base, "make the logo purple"); assert.ok(c.notUnderstood); assert.deepEqual(c.params, base);
});

const R = (platform: PlatformId, plan: ReturnType<typeof planEdit>, m: Partial<Render["measured"]> = {}): Render => ({ platform, file: `renders/${platform}.mp4`, kind: plan.kind, plan, measured: { duration: plan.seconds, loudness: plan.musicId ? -14 : -70, blackSec: 0, bytes: 1, w: plan.w, h: plan.h, ...m } as Render["measured"] });
test("review team: checklists catch real problems; the supervisor picks a passing version and asks for one revision of weak footage", () => {
  const s = store(), p = lineProduct("coconut", s.products), day = makeBrief(s, "2027-01-12", "x", { line: "coconut", angle: "burn" }) as ContentDay;
  const ok = [R("ig-reel", planEdit(day, p, "ig-reel", "A", s.contentAssets!)), R("ig-feed", planEdit(day, p, "ig-feed", "A", s.contentAssets!))];
  const ed = editorReview(ok, "A", s.contentAssets!); assert.ok(ed.pass, ed.notes.join("; "));
  assert.ok(!editorReview([R("ig-reel", planEdit(day, p, "ig-reel", "A", s.contentAssets!), { duration: 45 })], "A", s.contentAssets!).pass, "too long for a reel");
  assert.ok(!editorReview([R("ig-reel", planEdit(day, p, "ig-reel", "A", s.contentAssets!), { w: 720, h: 1280 })], "A", s.contentAssets!).pass, "wrong size");
  assert.ok(!editorReview([R("ig-feed", planEdit(day, p, "ig-feed", "A", s.contentAssets!), { contrast: 2.1 })], "A", s.contentAssets!).pass, "words that cannot be read on the photo"); assert.ok(editorReview([R("ig-feed", planEdit(day, p, "ig-feed", "A", s.contentAssets!), { enlarged: 2.4 })], "A", s.contentAssets!).notes.some((n) => /enlarged 2.4 times/.test(n)));
  const pushy = planEdit(day, p, "ig-feed", "A", s.contentAssets!); pushy.slots[0].text = ["Unlock premium quality!"]; assert.ok(!editorReview([R("ig-feed", pushy)], "A", s.contentAssets!).pass, "advertising phrases do not pass");
  assert.ok(editorReview([R("ig-reel", { ...planEdit(day, p, "ig-reel", "A", s.contentAssets!), musicId: "m1" }, { loudness: -25 })], "A", s.contentAssets!).notes.some((n) => /LUFS/.test(n)), "a ticked track that is too quiet is noted"); const heard = editorReview([R("ig-reel", planEdit(day, p, "ig-reel", "A", s.contentAssets!), { loudness: -14 })], "A", s.contentAssets!); assert.ok(!heard.pass && heard.notes.some((n) => /there is sound in it/.test(n)), "a video with sound does not pass");
  const noRights = s.contentAssets!.map((a) => (a.id === "e1" ? { ...a, rights: false } : a)); assert.ok(!assetReview(ok, "A", noRights, day.date).pass, "rights not confirmed fails");
  const recent = s.contentAssets!.map((a) => (a.id === "e1" ? { ...a, used: [{ date: "2027-01-10", platform: "ig-reel" as PlatformId }] } : a)); assert.ok(assetReview(ok, "A", recent, day.date).notes.some((n) => /last 14 days/.test(n)));
  assert.ok(complianceReview(ok, "A", day, p, s.settings).pass);
  const priced = [R("ig-reel", { ...ok[0].plan, slots: ok[0].plan.slots.map((x, i) => (i === 1 ? { ...x, text: ["Only USD 999 per ton"] } : x)) })];
  assert.ok(complianceReview(priced, "A", day, p, s.settings).notes.some((n) => /price/.test(n)));
  const claimed = [R("ig-reel", { ...ok[0].plan, slots: ok[0].plan.slots.map((x, i) => (i === 1 ? { ...x, text: ["ISO certified factory"] } : x)) })]; assert.ok(!complianceReview(claimed, "A", day, p, s.settings).pass, "unverified certification fails");
  assert.ok(marketingReview(ok, "A", day, p, ["en", "ar", "tr"]).pass);
  const V = (id: string, variant: "A" | "B", rs: Render[], lib = s.contentAssets!): Version => { const rv = [editorReview(rs, variant, lib), assetReview(rs, variant, lib, day.date), marketingReview(rs, variant, day, p, ["en"]), complianceReview(rs, variant, day, p, s.settings)]; return { id, variant, round: 1, renders: rs, reviews: rv, score: rv.reduce((a, r) => a + r.score, 0), createdAt: "" }; };
  const good = V("V1A", "A", ok), bad = V("V1B", "B", [R("ig-reel", planEdit(day, p, "ig-reel", "B", s.contentAssets!), { duration: 45 })]);
  bad.score = 99; assert.equal(supervise([bad, good], { library: s.contentAssets!, params: day.params, canRevise: true }).chosen.id, "V1A", "a passing version wins over a higher score that fails");
  const weakLib = s.contentAssets!.map((a) => (a.id === "e1" ? { ...a, quality: { flags: ["A little soft"], level: "warn" as const } } : a));
  const sup = supervise([V("V1A", "A", ok, weakLib)], { library: weakLib, params: day.params, canRevise: true }); assert.deepEqual(sup.revise?.avoid, ["e1"]); assert.ok(sup.notes.some((n) => /another cut/.test(n)));
  assert.equal(supervise([V("V2A", "A", ok, weakLib)], { library: weakLib, params: day.params, canRevise: false }).revise, undefined, "no more revisions once the limit is reached");
  assert.equal(supervise([V("V2A", "A", ok, weakLib)], { library: weakLib, params: { ...day.params, avoid: ["e1"] }, canRevise: true }).revise, undefined, "nothing new to fix: no revision");
});

test("zip: standard CRC-32 and a readable archive", () => {
  assert.equal(crc32(Buffer.from("123456789")), 0xcbf43926);
  const z = zip([{ name: "a/x.txt", data: Buffer.from("hello") }, { name: "b.bin", data: Buffer.alloc(1000, 7) }]);
  assert.equal(z.readUInt32LE(0), 0x04034b50); assert.equal(z.readUInt32LE(z.length - 22), 0x06054b50); assert.equal(z.readUInt16LE(z.length - 12), 2);
  assert.equal(z.readUInt32LE(14), crc32(Buffer.from("hello")));
});

test("content day end to end with real rendering: brief, two versions, review, proposal waits for the owner, approval, packages at their time, change request", { timeout: 300000 }, async () => {
  const { ffmpeg } = await import("./media"); const { load, save, transact } = await import("../store"); const { ingest } = await import("./library");
  const { ensureBrief, runEdit, decideDay, requestChanges, contentTick, dayZip, localDate } = await import("./day");
  const src = path.join(TEST_DIR, "src"); fs.mkdirSync(src, { recursive: true });
  const make = (name: string, filter: string, extra: string[] = []) => ffmpeg(["-f", "lavfi", "-i", filter, ...extra, "-y", path.join(src, name)]);
  await make("ember.mp4", "testsrc2=s=720x1280:d=4:r=30", ["-c:v", "libx264", "-preset", "ultrafast"]); await make("burn.mp4", "testsrc=s=720x1280:d=4:r=30", ["-c:v", "libx264", "-preset", "ultrafast"]);
  await make("product.mp4", "mandelbrot=s=1280x720:r=30", ["-t", "4", "-c:v", "libx264", "-preset", "ultrafast"]); await make("photo.jpg", "testsrc2=s=1080x1350", ["-frames:v", "1"]); await make("music.mp3", "sine=f=220:d=20");
  const s = load(); s.inquiries = [];
  for (const [f, line, shot] of [["ember.mp4", "coconut", "ember"], ["burn.mp4", "coconut", "burn-test"], ["product.mp4", "coconut", "product"], ["photo.jpg", "coconut", "product"], ["music.mp3", "all", "other"]] as const) {
    const r = await ingest(s, { name: f, data: fs.readFileSync(path.join(src, f)), line, shot, rights: true, source: "test" }); assert.ok(r.ok, f);
  }
  assert.equal((await ingest(s, { name: "again.jpg", data: fs.readFileSync(path.join(src, "photo.jpg")), line: "coconut", shot: "product", rights: true })).ok, false, "exact duplicate refused");
  s.settings.content = { ...contentSettings(s), perDay: 1, platforms: ["ig-reel", "fb-reel", "ig-feed"], seconds: 9, postTimes: { ...contentSettings(s).postTimes, "ig-reel": "00:00", "fb-reel": "00:00", "ig-feed": "23:59" } };
  const date = localDate(); ensureBrief(s, date, { line: "coconut", angle: "burn" }); save(s);
  assert.ok(await runEdit(`CD-${date}`));
  let d = load().contentDays![0]; assert.equal(d.status, "awaiting-owner", d.log.map((l) => l.text).join(" | "));
  const final = d.versions.find((v) => v.id === d.chosen)!; assert.deepEqual(final.renders.map((r) => r.platform).sort(), ["fb-reel", "ig-feed", "ig-reel"]); assert.equal(final.renders.find((r) => r.platform === "fb-reel")!.file, final.renders.find((r) => r.platform === "ig-reel")!.file, "the Facebook reel is the Instagram reel, made once");
  assert.ok(d.versions.some((v) => v.variant === "A") && d.versions.some((v) => v.variant === "B"), "two versions compared");
  const reel = final.renders.find((r) => r.platform === "ig-reel")!; assert.ok(!reel.error, reel.error);
  assert.equal(reel.measured!.w, 1080); assert.equal(reel.measured!.h, 1920); assert.ok(reel.measured!.duration! >= 8 && reel.measured!.duration! <= 30); assert.ok(reel.measured!.loudness! <= -60, `silent, although there is music in the library (${reel.measured!.loudness})`); assert.equal(reel.sound, "none");
  assert.ok(final.reviews.some((r) => r.role === "Supervisor")); assert.ok(final.reviews.find((r) => r.role === "Compliance")!.pass);
  for (const role of ["Linguist", "Brand", "Visual check"] as const) assert.ok(final.reviews.some((r) => r.role === role), `${role} on the board`);
  assert.ok(final.reviews.find((r) => r.role === "Visual check")!.notes.some((n) => /skipped/.test(n)), "no image model in tests: the visual check says it was skipped");
  assert.ok(final.reviews.find((r) => r.role === "Brand")!.pass, "bundled logo present, clean test footage");
  assert.ok(d.log.some((l) => l.who === "Supervisor" && /^Board on the final cut/.test(l.text)));
  const prop = load().proposals.find((p) => p.id === d.proposalId)!; assert.equal(prop.status, "pending"); assert.equal(prop.action.type, "publish_content"); assert.equal(tierOf(prop.action.type), "approval");
  await contentTick(); assert.equal(load().contentDays![0].status, "awaiting-owner", "nothing moves without the owner");
  transact((st) => decideDay(st, d.id, "approved")); assert.equal(load().contentDays![0].status, "approved");
  await contentTick(new Date(`${date}T12:00:00`));
  d = load().contentDays![0]; assert.ok(d.packaged["ig-reel"], "reel time has passed: package written"); assert.ok(!d.packaged["ig-feed"], "feed time not yet");
  const pkg = path.join(process.env.MEDIA_DIR!, "packages", date, "ig-reel"); assert.ok(fs.readdirSync(pkg).some((f) => f.endsWith(".mp4"))); assert.ok(fs.readFileSync(path.join(pkg, "caption_all.txt"), "utf8").includes("krakacoal.com")); assert.ok(fs.existsSync(path.join(pkg, "caption_tr.txt")), "and every language alone");
  assert.ok(load().contentAssets!.some((a) => a.used.some((u) => u.platform === "ig-reel")), "assets marked as used");
  await contentTick(new Date(`${date}T23:59:30`)); assert.equal(load().contentDays![0].status, "done");
  assert.ok(dayZip(load(), load().contentDays![0]).length > 10000);
  // a change request on a later day re-edits; the rejected proposal stays in the audit trail
  const s2 = load(); s2.contentDays![0].status = "awaiting-owner"; const p2 = s2.proposals.find((p) => p.id === s2.contentDays![0].proposalId)!; p2.status = "pending"; save(s2);
  const f = transact((st) => requestChanges(st, `CD-${date}`, "shorter please")); assert.deepEqual(f.understood, ["faster cuts"]);
  assert.equal(contentSettings(load()).style?.params.pace, 1.2, "the change is remembered for the next days");
  assert.equal(makeBrief(load(), "2099-01-01", "x").params.pace, 1.2, "a new day starts from it");
  assert.equal(load().contentDays![0].status, "changes"); assert.equal(load().proposals.find((p) => p.id === p2.id)!.status, "rejected");
});

test("the daily pass waits for footage before editing by itself", async () => {
  const { load, transact } = await import("../store"); const { contentTick, localDate, jobRunning } = await import("./day");
  const date = localDate();
  transact((s) => { s.contentDays = []; s.contentAssets = []; s.settings.content = { ...contentSettings(s), perDay: 2, briefTime: "00:00", editTime: "00:00" }; });
  const r = await contentTick(new Date(`${date}T12:00:00`));
  const d = load().contentDays!.find((x) => x.date === date)!; assert.equal(load().contentDays!.length, 2, "two posts a day"); assert.ok(load().contentDays!.every((x) => x.status === "brief")); assert.equal(d.status, "brief"); assert.equal(r.started, null, "no footage: no edit"); assert.equal(jobRunning(), null);
});

test("editor: pictures use a real photo of a similar shape before a frame from a clip, as long as the photo shows what the words say", () => {
  const s = store(), p = lineProduct("coconut", s.products), burn = makeBrief(s, "2027-01-12", "x", { line: "coconut", angle: "burn" }), day = { ...burn, angle: "quality" as const };
  const lib = [A("vid", "ember", "video", { w: 1080, h: 1920 }), A("land", "product", "image", { w: 1920, h: 1080 }), A("port", "product", "image", { w: 1080, h: 1350 })];
  for (const pl of ["linkedin", "ig-feed", "fb-feed", "x-post"] as const) assert.notEqual(planEdit(day, p, pl, "A", lib).slots[0].assetId, "vid", pl);
  assert.equal(planEdit(day, p, "ig-feed", "A", [A("vid", "ember", "video")]).slots[0].assetId, "vid", "no photo: a frame from a clip"); assert.equal(planEdit(burn, p, "ig-feed", "A", lib).slots[0].assetId, "vid", "words about burning stand on something that burns");
});

test("every post: English, Arabic, Turkish and German in one caption, each with its hashtags, within the limits of every place", () => {
  const s = seedStore(), ar = /[\u0600-\u06ff]/, date = "2026-12-29", tr = /Endonezya|konteyner|kömür/i, de = /Indonesien|Container|Kohle|Asche/;
  for (const l of LINES) for (const a of ANGLES) for (const skip of [0, 1, 2]) for (const p of PLATFORMS) {
    const prod = lineProduct(l.id, s.products), t = fullCaption(prod, p, { angle: a.id, date, skip }), tags = t.match(/#\S+/g) ?? [], at = `${l.id} ${a.id} ${p.id}`; if (!p.maxCaption) { assert.equal(t, ""); continue; }
    assert.ok(t.length <= p.maxCaption && tags.length <= p.maxHashtags && new Set(tags.map((x) => x.toLowerCase())).size === tags.length, `${at}: ${t.length}, ${tags.length} tags`); assert.ok(ar.test(t) && t.search(/[A-Za-z]/) < t.search(ar), `${at}: English first, Arabic after it`); assert.equal(slopIn(t), null, at); assert.ok(claimsCheck(t, s.settings).ok, at); assert.ok(!/undefined|\{t\}|\{n\}/.test(t), at);
    if (p.maxCaption > 400 && !p.id.startsWith("yt-")) { assert.ok(tr.test(t) && de.test(t), `${at}: all four languages`); assert.ok(tags.some((x) => ar.test(x)) && tags.length >= 5, at); assert.equal((t.match(/krakacoal\.com/g) ?? []).length, 4, `${at}: every language says where to ask`); }
    if (p.id === "tiktok") assert.equal(t.match(NOT_ON_TIKTOK), null, at); if (l.category !== "coconut") assert.ok(!/shisha|شيشة|nargile/i.test(t), `${at}: no shisha words on grill charcoal`);
  }
  const full = (id: PlatformId) => fullCaption(lineProduct("coconut", s.products), platformById(id), { angle: "burn", date }), n = (id: PlatformId) => (full(id).match(/#/g) ?? []).length;
  assert.equal(n("ig-reel"), 5, "Instagram takes five"); for (const id of ["tiktok", "linkedin"] as const) assert.ok(n(id) >= 60, `${id}: ${n(id)}`); assert.match(full("ig-feed"), /Kül oranı: %1,8–3[\s\S]*Asche: 1,8–3\u00a0%/, "numbers as Turks and Germans write them");
  const y = videoText(lineProduct("halaban", s.products), platformById("yt-short"), { angle: "burn", date }); assert.ok(y.length <= YOUTUBE_TEXT.maxCaption && (y.match(/#/g) ?? []).length <= 60, "more than 60 hashtags and YouTube ignores them all"); assert.match(y, /6\.800–7\.700/);
  const own = fullCaption(lineProduct("coconut", s.products), platformById("ig-feed"), { angle: "burn", date, lines: { en: "A lounge that changes coals less often serves more guests in peace." } }); assert.match(own, /serves more guests/); assert.match(own, /كلما طال/, "a language the copywriter did not write keeps the fixed sentence");
  const by = byHandTags(lineProduct("coconut", s.products), { angle: "burn", date }); assert.equal(by.length, 5); assert.ok(by.every((x) => full("tiktok").includes(x)) && by.some((x) => ar.test(x)));
  assert.match(fullCaption(lineProduct("coconut", s.products), platformById("ig-feed"), { angle: "burn", date, langs: ["en", "nl"] }), /Indonesië/);
});
