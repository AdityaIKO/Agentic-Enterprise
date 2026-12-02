import "./test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { withCards, applyFeedback, fillToMin, STYLE } from "./edit";
import { cardSvg, logoSpot } from "./overlay";
import { framed } from "./review";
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

test("text scenes: the words of middle shots move onto their own scene; the hook keeps its words", () => {
  const slots = [S("hook", 2, ["Hook"]), S("body", 1.8, ["Low ash · long burn"]), S("body", 1.8), S("proof", 1.8, ["Lab-verified"])];
  withCards(slots, 1.9);
  assert.deepEqual(slots.map((x) => x.role), ["hook", "card", "body", "body", "card", "proof"]);
  assert.deepEqual(slots[0].text, ["Hook"]); assert.deepEqual(slots[1].text, ["Low ash · long burn"]); assert.deepEqual(slots[2].text, []);
});

test("text scenes fit a 15-second story: a wordless shot goes first, then the last scene", () => {
  const slots = [S("hook", 2, ["Hook"]), S("body", 1.75, ["A"]), S("body", 1.75), S("body", 1.75, ["B"]), S("body", 1.75), S("body", 1.75), S("proof", 1.75, ["C"])];
  withCards(slots, 1.9, 15);
  const total = slots.reduce((a, x) => a + x.dur, 0) + STYLE.endSec;
  assert.ok(total <= 15, String(total));
  assert.ok(slots.filter((x) => x.role === "card").length >= 2, "keeps text scenes by dropping quiet shots first");
  assert.ok(slots.every((x, i) => x.role !== "card" || slots[i + 1]?.text.length === 0), "a scene's words are not repeated on its shot");
});

test("change requests understood: bigger footage, text too fast, no text scenes", () => {
  const p = { ...DEFAULT_PARAMS };
  assert.equal(applyFeedback(p, "the video is too small, zoom in").params.frame, "fill");
  const slow = applyFeedback(p, "text too fast, can't read it"); assert.equal(slow.params.cards, true); assert.ok(slow.params.cardSec! > STYLE.cardSec);
  assert.equal(applyFeedback(p, "no text scenes please").params.cards, false);
  assert.equal(applyFeedback(p, "show the whole frame, don't crop").params.frame, "framed");
  assert.notEqual(applyFeedback(p, "text too small").params.frame, "fill", "small text is not a request for bigger footage");
});

test("landscape footage in a vertical video is framed, unless the owner asked to fill", () => {
  const plan = { w: 1080, h: 1920, params: { ...DEFAULT_PARAMS } };
  assert.equal(framed(plan, { w: 848, h: 480 }), true);
  assert.equal(framed(plan, { w: 1080, h: 1920 }), false);
  assert.equal(framed({ ...plan, params: { ...plan.params, frame: "fill" } }, { w: 848, h: 480 }), false);
});

test("a text scene splits at the dot, first line white and the next in ember, inside the safe zone", () => {
  const plan = { platform: "ig-reel", variant: "A", w: 1080, h: 1920, kind: "video", slots: [], lang: "en", seconds: 0, params: { ...DEFAULT_PARAMS } } as EditPlan;
  const c = cardSvg(plan, S("card", 1.9, ["Low ash · long burn"]));
  assert.match(c.svg, /fill="#ffffff"[^>]*>Low ash</); assert.match(c.svg, /fill="#ff8a1f"[^>]*>long burn</);
  assert.ok(c.boxes[0].y > 250 && c.boxes[0].y + c.boxes[0].h < 1920 - 420);
  const L = logoSpot(plan); assert.ok(L.x + L.size <= 1080 && L.y >= 220);
});

test("logo upload: too small refused, a picture without transparency accepted with a note", async () => {
  const tiny = await sharp({ create: { width: 100, height: 100, channels: 3, background: "#f60" } }).png().toBuffer();
  assert.equal((await saveLogo(tiny)).ok, false);
  const flat = await sharp({ create: { width: 512, height: 512, channels: 3, background: "#f60" } }).jpeg().toBuffer();
  const r = await saveLogo(flat); assert.ok(r.ok); if (r.ok) { assert.match(r.note, /transparent/); assert.equal(r.file, "brand/logo.png"); }
  const clear = await sharp({ create: { width: 512, height: 512, channels: 4, background: { r: 255, g: 100, b: 0, alpha: 0.5 } } }).png().toBuffer();
  const r2 = await saveLogo(clear); assert.ok(r2.ok); if (r2.ok) assert.equal(r2.note, "");
});

test("short library: the cut is stretched on text scenes and photos to reach the platform minimum, clips keep their length", () => {
  const slots = [S("hook", 2, ["Hook"]), S("card", 1.9, ["a"]), { ...S("body", 1.9), still: true }, S("card", 1.9, ["b"]), S("proof", 1.9), S("end", 2.5)];
  fillToMin(slots, 13, STYLE.maxShotVertical);
  const total = slots.reduce((a, x) => a + x.dur, 0);
  assert.ok(total >= 13, `total ${total}`);
  assert.equal(slots[0].dur, 2); assert.equal(slots[4].dur, 1.9);                 // hook and the clip untouched
  assert.ok(slots.every((x) => x.role !== "card" || x.dur <= STYLE.maxCardSec));
});

test("a text scene may run to three lines and shrinks before it is cut", () => {
  const plan = { platform: "tiktok", variant: "A", w: 1080, h: 1920, kind: "video", slots: [], lang: "en", seconds: 10, params: DEFAULT_PARAMS } as unknown as EditPlan;
  const b = cardSvg(plan, S("card", 1.9, ["Coconut shisha charcoal direct from Indonesia"])).boxes[0];
  assert.ok(b.lines <= STYLE.cardLines && b.lines <= (b.maxLines ?? 0));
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
  const before = { ...DEFAULT_PARAMS }, after = { ...DEFAULT_PARAMS, frame: "fill" as const, cardSec: 2.3, avoid: ["x"] };
  const st = learnTaste(undefined, before, after, "bigger video, text too fast", ["footage fills the screen"]);
  assert.deepEqual(st.params, { frame: "fill", cardSec: 2.3 }); assert.equal(st.notes.length, 1);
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
  assert.equal((looks as { look: { watermark: boolean } }[])[0].look.watermark, true); assert.equal(sent.messages[1].content[1].type, "image_url");
  const fin = await lookAtFinal([R()], { ep, grab: async () => Buffer.from("f"), fetch: async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '{"issues": [{"frame": 1, "problem": "text cut off at the right edge"}]}' } }] }) }) });
  assert.ok("ok" in fin && !fin.ok); const v = visualReview([R()], "A", [asset("AS-1", { vision: { at: "x", model: "m", watermark: false, foreignLogo: false, blurry: true, notes: "soft" } }), asset("AS-2", { vision: { at: "x", model: "m", watermark: false, foreignLogo: false, blurry: false, notes: "" } })], null, fin);
  assert.ok(!v.pass); assert.ok(v.notes.some((n) => /hook: text cut off/.test(n))); assert.ok(v.notes.some((n) => /AS-1 looks blurry/.test(n)));
});

test("linguist: hard caption problems fail, a missing language model is said plainly, one model review per language", async () => {
  const s = seedStore(), p = lineProduct("coconut", s.products); let calls = 0;
  const fakeReview = async (text: string, lang: LangId): Promise<Report> => { calls++; return { lang, checks: [{ id: "numbers", ok: lang !== "tr", detail: "a number changed" }], rounds: 0, finalText: text, score: 4, status: "pass", notes: [] }; };
  const rs = [R(), R({ platform: "ig-feed", kind: "image" })], cache = new Map();
  const r = await linguistReview(rs, "A", { langs: ["en", "ar", "tr"] }, p, s.settings, cache, { review: fakeReview });
  assert.equal(calls, 2); assert.ok(!r.pass); assert.ok(r.notes.some((n) => /Türkçe caption: a number changed/.test(n))); assert.ok(r.notes.some((n) => /not checked by a language model/.test(n)));
  await linguistReview(rs, "A", { langs: ["en", "ar", "tr"] }, p, s.settings, cache, { review: fakeReview }); assert.equal(calls, 2, "cached for the next version");
  assert.ok((await linguistReview(rs, "A", { langs: ["en"] }, p, s.settings, new Map())).pass);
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
