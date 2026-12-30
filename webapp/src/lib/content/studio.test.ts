import "./test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { applyFeedback, fillToMin, framed, planEdit, STYLE } from "./edit";
import { layout } from "./overlay";
import { inkOf } from "./letters";
import { tone, pinkGlow, toneBuffer, whiteContrast } from "./grade";
import { saveLogo } from "./brand";
import { DEFAULT_PARAMS } from "./plan";
import type { EditPlan, EditSlot, ContentDay, ContentAsset, Render, Review, Version } from "./types";
import { performance, outcome, learnTaste, tasteText, insightsDue } from "./learn";
import { brandReview, visualReview, lookAtAssets, lookAtFinal, linguistReview } from "./board";
import { fixesFor, supervise, boardLine } from "./review";
import { seedStore } from "../seed";
import { lineProduct } from "./lines";
import type { LangId } from "../agents/content";
import type { Report } from "../agents/linguist";

const S = (role: EditSlot["role"], dur: number, text: string[] = []): EditSlot => ({ role, start: 0, dur, text });

test("answers stand on a panel below the running footage; without the panel they go onto the footage; a story stays within 15 seconds", () => {
  const p = lineProduct("coconut", seedStore().products), clip = (id: string, shot: ContentAsset["shot"], o: Partial<ContentAsset> = {}) => asset(id, { kind: "video", shot, duration: 8, w: 1080, h: 1920, ...o });
  const lib = [clip("e1", "ember"), clip("e2", "burn-test"), clip("e3", "ember"), clip("p1", "product"), clip("p2", "product"), clip("l1", "lab")], d = { ...day({ date: "2026-12-24" }), params: { ...DEFAULT_PARAMS, music: false } };
  const a = planEdit(d, p, "ig-story-video", "A", lib); assert.ok(a.seconds <= 15 && a.seconds >= 14, String(a.seconds)); assert.deepEqual(a.slots[0].text, ["How long does it burn?", "Coconut shisha charcoal"]);
  assert.deepEqual(a.slots[1].text, ["2–3 h", "burn time"]); assert.equal(a.slots[1].panel, true); assert.ok(a.slots.some((x) => x.role === "body" && !x.text.length && !x.panel), "a clean shot in between");
  assert.ok(planEdit({ ...d, params: { ...d.params, cards: false } }, p, "ig-reel", "A", lib).slots.slice(1, -1).every((x) => !x.panel));
  const wide = lib.map((x) => ({ ...x, w: 1920, h: 1080 })), w = planEdit(d, p, "ig-reel", "A", wide); assert.ok(w.slots.slice(0, -1).every((x) => x.panel), "landscape clips stand above the panel instead of being blown up"); assert.ok(w.slots.slice(1, -1).every((x) => x.text.length), "and keep the last answer until the next one");
});

test("colour: only embers the camera recorded as pink are turned back to orange; charcoal, skin, boxes and orange embers stay as filmed", () => {
  const hue = ([r, g, b]: number[]) => { const v = Math.max(r, g, b), d = v - Math.min(r, g, b); return ((60 * (v === r ? (g - b) / d : v === g ? 2 + (b - r) / d : 4 + (r - g) / d)) + 360) % 360; }, on = { glow: true, lift: 0 };
  const pink = tone(1, 0.3, 0.55, on), h = hue(pink); assert.ok(h < 20 || h > 355, `pink ember becomes orange-red: ${h}`); assert.equal(Math.max(...pink), 1, "as bright as before");
  for (const [n, c] of [["charcoal", [0.12, 0.12, 0.13]], ["skin", [0.78, 0.58, 0.46]], ["blue bag", [0.1, 0.2, 0.6]], ["green box", [0.4, 0.6, 0.3]], ["orange ember", [1, 0.45, 0.1]]] as const) tone(c[0], c[1], c[2], on).forEach((x, i) => assert.ok(Math.abs(x - c[i]) < 0.02, `${n} stays: ${x} vs ${c[i]}`));
  assert.deepEqual(tone(1, 0.3, 0.55, { glow: false, lift: 0 }), [1, 0.3, 0.55]);
  const px = Buffer.from(Array.from({ length: 300 }, (_, i) => (i < 60 ? [255, 70, 140] : [40, 40, 42])).flat()); assert.ok(pinkGlow(px, 3) > 0.1); assert.ok(pinkGlow(toneBuffer(Buffer.from(px), 3, on), 3) < 0.01, "after the repair nothing glows pink");
  assert.ok(whiteContrast(Buffer.alloc(300, 20), 3) > 15); assert.ok(whiteContrast(Buffer.alloc(300, 230), 3) < 1.5);
});

test("change requests understood: bigger footage, text too fast, no text scenes", () => {
  const p = { ...DEFAULT_PARAMS };
  assert.equal(applyFeedback(p, "the video is too small, zoom in").params.frame, "fill");
  const slow = applyFeedback(p, "text too fast, can't read it"); assert.equal(slow.params.cards, true); assert.ok(slow.params.cardSec! > STYLE.cardSec);
  assert.equal(applyFeedback(p, "no text scenes please").params.cards, false); assert.equal(applyFeedback(p, "ganti teks").params.words, 1); assert.equal(applyFeedback(p, "another photo please").params.hookSkip, 1); assert.equal(applyFeedback(p, "use the original colours").params.glow, false);
  assert.equal(applyFeedback(p, "show the whole frame, don't crop").params.frame, "framed");
  assert.notEqual(applyFeedback(p, "text too small").params.frame, "fill", "small text is not a request for bigger footage");
});

test("the soft look: full pictures, words on a shade in the picture, footage of another shape melts into the ground; plans made before it keep their panel", () => {
  const p = lineProduct("coconut", seedStore().products), lib = [asset("e1", { kind: "video", shot: "ember", duration: 8, w: 1080, h: 1920 }), asset("w1", { kind: "video", shot: "burn-test", duration: 8, w: 1920, h: 1080 }), asset("p1", { kind: "image", shot: "product", w: 1500, h: 2000 }), asset("p2", { kind: "image", shot: "product", w: 1500, h: 1000 })];
  const d = { ...day({ date: "2026-12-24" }), params: { ...DEFAULT_PARAMS } }, soft = planEdit(d, p, "ig-reel", "A", lib), box = planEdit({ ...d, params: { ...d.params, look: "box" } }, p, "ig-reel", "A", lib), full = { x: 0, y: 0, w: 1080, h: 1920 };
  assert.equal(soft.look, "soft"); assert.equal(box.look, undefined); assert.deepEqual(box.slots.map((x) => [x.assetId, x.dur, x.text]), soft.slots.map((x) => [x.assetId, x.dur, x.text]), "the look changes the picture, not the cut");
  assert.ok(new Set(soft.slots.map((x) => lib.find((a) => a.id === x.assetId)?.kind)).size === 2, "one video is put together from clips and photos");
  for (const x of soft.slots) { const L = layout(soft, x), a = lib.find((y) => y.id === x.assetId)!, wide = a.w! / a.h! > 0.8 && x.role !== "end"; assert.equal(!!x.melt, wide, `${x.role} ${x.assetId}`); if (wide) assert.ok(L.photo.w === 1080 && L.photo.h > 1000 && L.photo.h < 1920); else assert.deepEqual(L.photo, full); assert.ok(L.boxes.every((b) => b.onPhoto), "the words are measured against the picture"); assert.equal(L.steps?.length ?? 0, x.role === "end" ? 2 : x.text.length, "the words come in one piece at a time"); }
  assert.ok(layout(box, box.slots[1]).photo.h < 1200, "the box look keeps its panel"); const old = { ...soft, look: undefined }; assert.ok(layout(old, old.slots[1]).photo.h < 1200, "a plan made before the soft look is drawn as it was");
  const wideTv = planEdit(d, p, "yt-video", "A", lib); assert.ok(wideTv.slots.filter((x) => x.role !== "end" && ["e1", "p1"].includes(x.assetId!)).every((x) => x.melt), "a tall clip in a wide video melts at its side"); assert.ok(wideTv.slots.slice(1, -1).every((x) => !x.melt || x.text.length), "and its dark side is never empty");
});

test("the soft look adds no colour of its own: no pink or purple in any corner", () => {
  const p = lineProduct("coconut", seedStore().products), lib = [asset("p1", { kind: "image", shot: "product", w: 1500, h: 1000 })], warm = /^#(0a0d12|1a2029|ff930f|fff|ffffff|c9ced6|ff4500|efeeeb|17140f|5d564c|cbc6bd|b83200|c23a00)$/i;
  for (const pl of ["ig-feed", "ig-story", "linkedin", "x-post", "ig-reel", "yt-video"] as const) { const plan = planEdit({ ...day({ date: "2026-12-24" }), params: { ...DEFAULT_PARAMS } }, p, pl, "A", lib); for (const x of plan.slots) for (const c of layout(plan, x).back.match(/#[0-9a-f]{3,6}\b/gi) ?? []) assert.match(c, warm, `${pl} ${x.role}: ${c}`); }
});

test("the look is a choice: asked for in plain words, remembered, and never by accident", () => {
  const p = { ...DEFAULT_PARAMS };
  for (const t of ["remove the black box", "no black box please", "can the black box become a gradient", "use a gradient", "text over the image", "full image please", "tanpa kotak hitam"]) assert.equal(applyFeedback({ ...p, look: "box" }, t).params.look, "soft", t);
  for (const t of ["put the words on a black box", "I want the dark panel", "hard cuts please"]) assert.equal(applyFeedback(p, t).params.look, "box", t);
  for (const t of ["brighter", "shorter", "another photo please", "text too fast", "bigger text"]) assert.equal(applyFeedback(p, t).params.look, undefined, t);
  assert.equal(learnTaste(undefined, p, { ...p, look: "box" }, "black box", ["words on a plain dark box"]).params.look, "box"); assert.match(tasteText({ params: { look: "box" }, notes: [] }).join(), /plain dark box/);
});

test("words of every length are set in every size without hanging, and a coloured line needs more shade than a white one", () => {
  const p = lineProduct("coconut", seedStore().products), lib = [asset("p1", { kind: "image", shot: "product", w: 1500, h: 1900 })];
  for (const textScale of [0.8, 0.9, 1.1, 1.3]) for (const lang of ["en", "ar", "de", "tr", "ja"] as LangId[]) for (const pl of ["ig-feed", "ig-story", "x-post", "yt-thumb", "ig-reel", "yt-video"] as const) for (const x of planEdit({ ...day({ date: "2026-12-24", screenLang: lang }), params: { ...DEFAULT_PARAMS, textScale } }, p, pl, "A", lib).slots) {
    const plan = planEdit({ ...day({ date: "2026-12-24", screenLang: lang }), params: { ...DEFAULT_PARAMS, textScale } }, p, pl, "A", lib); assert.ok(layout(plan, { ...x, facts: x.facts && [["x".repeat(60), "y".repeat(60)], ...x.facts] }).boxes.every((b) => b.x >= 0 && b.x + b.w <= plan.w + 1), `${textScale} ${lang} ${pl}`); }
  assert.equal(inkOf("#ffffff"), 1); assert.ok(inkOf("#ff930f") > 0.4 && inkOf("#ff930f") < 0.5); assert.ok(inkOf("#ff930f", true) > inkOf("#ff930f"), "big letters need less");
});

test("landscape footage in a vertical video is framed, unless the owner asked to fill", () => {
  const plan = { w: 1080, h: 1920, params: { ...DEFAULT_PARAMS } };
  assert.equal(framed(plan, { w: 848, h: 480 }), true);
  assert.equal(framed(plan, { w: 1080, h: 1920 }), false);
  assert.equal(framed({ ...plan, params: { ...plan.params, frame: "fill" } }, { w: 848, h: 480 }), false);
});

test("logo upload: too small refused, a picture without transparency accepted with a note", async () => {
  const tiny = await sharp({ create: { width: 100, height: 100, channels: 3, background: "#f60" } }).png().toBuffer();
  assert.equal((await saveLogo(tiny)).ok, false);
  const flat = await sharp({ create: { width: 512, height: 512, channels: 3, background: "#f60" } }).jpeg().toBuffer();
  const r = await saveLogo(flat); assert.ok(r.ok); if (r.ok) { assert.match(r.note, /transparent/); assert.equal(r.file, "brand/logo.png"); }
  const clear = await sharp({ create: { width: 512, height: 512, channels: 4, background: { r: 255, g: 100, b: 0, alpha: 0.5 } } }).png().toBuffer();
  const r2 = await saveLogo(clear); assert.ok(r2.ok); if (r2.ok) assert.equal(r2.note, "");
});

test("short library: the cut is stretched on shots with words and on photos to reach the platform minimum, never past the end of a clip", () => {
  const slots: EditSlot[] = [S("hook", 2, ["Hook"]), { ...S("body", 1.9, ["a"]), panel: true, assetId: "v" }, { ...S("body", 1.9), still: true }, { ...S("proof", 1.9, ["b"]), panel: true, still: true }, S("end", 2.5)];
  fillToMin(slots, 13, STYLE.maxShotVertical, new Map([["v", asset("v", { kind: "video", duration: 2.4 })]]));
  const total = slots.reduce((a, x) => a + x.dur, 0); assert.ok(total >= 13, `total ${total}`); assert.equal(slots[0].dur, 2, "the opening stays short"); assert.ok(slots[1].dur <= 2.31, "a clip of 2.4 s is not stretched past its end"); assert.ok(slots.every((x) => x.dur <= STYLE.maxShotVertical + 0.01));
});

// ---------------------------------------------------------------- learning, board, supervisor
const day = (o: Partial<ContentDay>): ContentDay => ({ id: `CD-${o.date}`, date: "2026-11-01", line: "coconut", angle: "burn", title: "t", why: [], platforms: [], langs: ["en"], screenLang: "en", seconds: 15, needs: [],
  status: "done", createdAt: "x", log: [], versions: [], feedback: [], params: DEFAULT_PARAMS, packaged: {}, proposalId: "P", ...o });

test("results: approvals, skips and post numbers move a line's score a little, with the reason", () => {
  const days = [day({ date: "2026-11-20" }), day({ date: "2026-11-22" }), day({ date: "2026-11-24", status: "skipped" }), day({ date: "2026-11-25", line: "sawdust" })];
  const sig = performance(days, "2026-12-01", { line: "coconut" }, "Coconut")!;
  assert.ok(sig.score > 0 && sig.score <= 0.8, String(sig.score)); assert.match(sig.why, /approved 2 of 3/);
  assert.equal(performance(days, "2026-12-01", { line: "halaban" }, "Halaban"), null, "no history, no signal");
  const withNumbers = [day({ date: "2026-11-20", insights: { "ig-reel": { at: "x", reach: 100, interactions: 10 } } }), day({ date: "2026-11-23", insights: { "ig-reel": { at: "x", reach: 100, interactions: 8 } } }), day({ date: "2026-11-21", line: "sawdust", insights: { "ig-reel": { at: "x", reach: 100, interactions: 2 } } }), day({ date: "2026-11-22", line: "sawdust", insights: { "ig-reel": { at: "x", reach: 100, interactions: 3 } } })];
  assert.ok(performance(withNumbers, "2026-12-01", { line: "coconut" }, "C")!.score > performance(withNumbers, "2026-12-01", { line: "sawdust" }, "S")!.score, "the line that engages better scores higher");
  assert.equal(outcome({ status: "skipped", feedback: [], proposalId: undefined }), null, "a skipped brief that never reached the owner says nothing");
});

test("taste: a change request stays for the next days; per-day fixes do not", () => {
  const before = { ...DEFAULT_PARAMS }, after = { ...DEFAULT_PARAMS, frame: "fill" as const, cardSec: 3, avoid: ["x"] };
  const st = learnTaste(undefined, before, after, "bigger video, text too fast", ["footage fills the screen"]);
  assert.deepEqual(st.params, { frame: "fill", cardSec: 3 }); assert.equal(st.notes.length, 1);
  assert.ok(tasteText(st).some((t) => /fills the screen/.test(t)));
  assert.equal(learnTaste(st, before, before, "nice", []).notes.length, 1, "nothing changed, nothing noted");
});

test("insights are read for Instagram posts 1-14 days old, not stories, not twice in 3 days", () => {
  const now = Date.parse("2026-12-10T12:00:00Z"), at = (d: number) => new Date(now - d * 86400000).toISOString();
  const s = { contentDays: [day({ date: "2026-12-05", published: { "ig-reel": { t: at(5), id: "R1" }, "ig-story": { t: at(5), id: "S1" }, "fb-feed": { t: at(5), id: "F1" } } }),
    day({ date: "2026-12-01", published: { "ig-feed": { t: at(9), id: "P1" } }, insights: { "ig-feed": { at: at(1), reach: 1 } } }), day({ date: "2026-11-01", published: { "ig-feed": { t: at(30), id: "OLD" } } })] };
  assert.deepEqual(insightsDue(s, now).map((x) => x.id), ["R1"]);
});

const plan = (o: Partial<EditPlan> = {}): EditPlan => ({ platform: "ig-reel", variant: "A", w: 1080, h: 1920, kind: "video", lang: "en", seconds: 10, params: DEFAULT_PARAMS,
  slots: [{ role: "hook", assetId: "AS-1", start: 0, dur: 2, text: ["Hook"] }, { role: "body", assetId: "AS-2", start: 0, dur: 2, text: [] }, { role: "end", start: 0, dur: 2.5, text: ["Request a quote", "krakacoal.com"] }], ...o });
const R = (o: Partial<Render> = {}): Render => ({ platform: "ig-reel", file: "x.mp4", kind: "video", plan: plan(), ...o });
const asset = (id: string, o: Partial<ContentAsset> = {}): ContentAsset => ({ id, kind: "image", file: `assets/${id}`, original: id, bytes: 1, sha256: id, line: "coconut", shot: "ember", note: "", rights: true, uploadedAt: "x", source: "test", quality: { flags: [], level: "good" }, used: [], ...o });

test("brand: a watermark the visual check saw, or one the owner noted, fails; no logo fails", () => {
  const lib = [asset("AS-1", { vision: { at: "x", model: "m", watermark: true, foreignLogo: false, blurry: false, notes: "diagonal Kraka Coal Indonesia text" } }), asset("AS-2")];
  const b = brandReview([R()], "A", lib, "/logo.png"); assert.ok(!b.pass); assert.ok(b.notes.some((n) => /AS-1 carries a watermark/.test(n)));
  assert.ok(!brandReview([R()], "A", [asset("AS-1", { note: "old CapCut watermark" }), asset("AS-2")], "/logo.png").pass);
  assert.ok(brandReview([R()], "A", [asset("AS-1"), asset("AS-2")], "/logo.png").pass);
  assert.ok(!brandReview([R()], "A", [asset("AS-1"), asset("AS-2")], undefined).pass, "no logo file");
});

test("visual check: says it was skipped without an image model, never a silent pass; reads looks and final frames from the model", async () => {
  const sk = visualReview([R()], "A", [asset("AS-1"), asset("AS-2")], "no image model set");
  assert.ok(sk.checks.some((x) => !x.ok && /skipped/.test(x.note))); assert.equal(await lookAtAssets([R()], [], { ep: null }).then((x) => "skipped" in x), true);
  const ep = { model: "vision-1", baseUrl: "http://v", apiKey: "K" }; let sent: any = null;
  const fetchOk = async (_u: string, init: RequestInit) => { sent = JSON.parse(String(init.body)); return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '{"watermark": true, "foreign_logo": false, "blurry": false, "notes": "faint diagonal text"}' } }] }) }; };
  const looks = await lookAtAssets([R()], [asset("AS-1"), asset("AS-2", { vision: { at: "x", model: "m", watermark: false, foreignLogo: false, blurry: false, notes: "" } })], { ep, fetch: fetchOk, frame: async () => Buffer.from("jpg") });
  assert.ok(Array.isArray(looks)); assert.deepEqual((looks as { id: string }[]).map((x) => x.id), ["AS-1"], "a file already looked at is not sent again");
  const old = (rule?: number, foreignLogo = true) => asset("AS-2", { vision: { at: "x", model: "m", watermark: false, foreignLogo, blurry: false, notes: "", rule } }), again = async (a: ContentAsset) => ((await lookAtAssets([R()], [asset("AS-1", { vision: { at: "x", model: "m", watermark: false, foreignLogo: false, blurry: false, notes: "" } }), a], { ep, fetch: fetchOk, frame: async () => Buffer.from("jpg") })) as { id: string }[]).map((x) => x.id);
  assert.deepEqual([await again(old()), await again(old(2)), await again(old(undefined, false))], [["AS-2"], [], []], "a logo found under the older question is looked at once more, nothing else"); assert.match(String(sent.messages[0].content), /shipping line/);
  assert.equal((looks as { look: { watermark: boolean } }[])[0].look.watermark, true); assert.equal(sent.messages[1].content[1].type, "image_url");
  const fin = await lookAtFinal([R()], { ep, grab: async () => Buffer.from("f"), fetch: async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '{"issues": [{"frame": 1, "problem": "text cut off at the right edge"}]}' } }] }) }) });
  assert.ok("ok" in fin && !fin.ok); const v = visualReview([R()], "A", [asset("AS-1", { vision: { at: "x", model: "m", watermark: false, foreignLogo: false, blurry: true, notes: "soft" } }), asset("AS-2", { vision: { at: "x", model: "m", watermark: false, foreignLogo: false, blurry: false, notes: "" } })], null, fin);
  assert.ok(!v.pass); assert.ok(v.notes.some((n) => /opening: text cut off/.test(n))); assert.ok(v.notes.some((n) => /AS-1 looks blurry/.test(n)));
});

test("linguist: hard caption problems fail, a missing language model is said plainly, one model review per language", async () => {
  const s = seedStore(), p = lineProduct("coconut", s.products); let calls = 0;
  const fakeReview = async (text: string, lang: LangId): Promise<Report> => { calls++; return { lang, checks: [{ id: "numbers", ok: lang !== "tr", detail: "a number changed" }], rounds: 0, finalText: text, score: 4, status: "pass", notes: [] }; };
  const rs = [R(), R({ platform: "ig-feed", kind: "image" })], cache = new Map();
  const r = await linguistReview(rs, "A", day({ date: "2026-12-24", langs: ["en", "ar", "tr"], post: ["en", "ar", "tr"] }), p, s.settings, cache, { review: fakeReview });
  assert.equal(calls, 2); assert.ok(!r.pass); assert.ok(r.notes.some((n) => /Türkçe caption: a number changed/.test(n))); assert.ok(r.notes.some((n) => /not checked by a language model/.test(n)));
  await linguistReview(rs, "A", day({ date: "2026-12-24", langs: ["en", "ar", "tr"], post: ["en", "ar", "tr"] }), p, s.settings, cache, { review: fakeReview }); assert.equal(calls, 2, "cached for the next version");
  assert.ok((await linguistReview(rs, "A", day({ date: "2026-12-24", langs: ["en"], post: ["en"] }), p, s.settings, new Map())).pass);
});

test("supervisor: the board's findings become fixes for another cut; the owner gets one line per reviewer", () => {
  const rv = (role: Review["role"], checks: Review["checks"]): Review => ({ role, variant: "A", score: 3, pass: !checks.some((x) => !x.ok && x.level === "fail"), checks, notes: [] });
  const v: Version = { id: "V1A", variant: "A", round: 1, renders: [R()], score: 10, createdAt: "x", reviews: [
    rv("Editor", [{ id: "ig-reel:lines", ok: false, level: "fail", note: "lines" }, { id: "ig-reel:hold", ok: false, level: "warn", note: "hold" }]),
    rv("Brand", [{ id: "AS-1:watermark", ok: false, level: "fail", note: "stamp" }]), rv("Linguist", [{ id: "model", ok: false, level: "warn", note: "not checked by a language model" }]), rv("Marketing", [{ id: "x", ok: true, level: "warn", note: "" }])] };
  const f = fixesFor(v, [asset("AS-1"), asset("AS-2")], DEFAULT_PARAMS);
  assert.deepEqual(f.revise.avoid, ["AS-1"]); assert.equal(f.revise.textScale, 0.9); assert.ok((f.revise.cardSec ?? 0) > DEFAULT_PARAMS.cardSec!);
  const sup = supervise([v], { library: [asset("AS-1")], params: DEFAULT_PARAMS, canRevise: true }); assert.ok(sup.revise); assert.ok(sup.notes.some((n) => /another cut: swap footage/.test(n)));
  assert.equal(boardLine(v.reviews), "Editor must fix 1 · Brand must fix 1 · Linguist skipped · Marketing ok");
});

test("the last look opens the finished files themselves, and a file it cannot open never stops the edit", async () => {
  const { ffmpeg, dirs, ensureDirs, rel } = await import("./media"), path = await import("node:path"), sharp = (await import("sharp")).default; ensureDirs();
  const v = path.join(dirs.renders, "look.mp4"), i = path.join(dirs.renders, "look.jpg"); await ffmpeg(["-f", "lavfi", "-i", "color=c=red:s=270x480:d=2:r=10", "-pix_fmt", "yuv420p", "-y", v]); await sharp({ create: { width: 270, height: 340, channels: 3, background: "#7a4a2a" } }).jpeg({ quality: 92, progressive: true, mozjpeg: true, chromaSubsampling: "4:4:4" }).toFile(i);          // written like the renderer writes them: the video tool cannot read these
  const ep = { baseUrl: "http://x", apiKey: "", model: "m" } as never, seen: number[] = [], fetch = async (_: string, o: { body?: unknown }) => { seen.push((String(o.body).match(/data:image\/jpeg;base64,[A-Za-z0-9+/]{100}/g) ?? []).length); return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '{"issues": []}' } }] }) }; };
  const plan = (n: number) => ({ slots: Array.from({ length: n }, () => ({ role: "hook", start: 0, dur: 1, text: ["Words"] })) }), rs = [{ platform: "ig-reel", kind: "video", file: rel(v), plan: plan(2) }, { platform: "ig-feed", kind: "image", file: rel(i), plan: plan(1) }] as never[];
  assert.deepEqual(await lookAtFinal(rs, { ep, fetch: fetch as never }), { ok: true, issues: [], fix: undefined }); assert.deepEqual(seen, [3], "two frames of the video and the picture");
  const lost = await lookAtFinal([{ platform: "ig-reel", kind: "video", file: "renders/none.mp4", plan: plan(1) }] as never[], { ep, fetch: fetch as never }); assert.match((lost as { skipped: string }).skipped, /could not be opened/);
});
