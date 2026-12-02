import "./test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { withCards, applyFeedback, fillToMin, STYLE } from "./edit";
import { cardSvg, logoSpot } from "./overlay";
import { framed } from "./review";
import { saveLogo } from "./brand";
import { DEFAULT_PARAMS } from "./plan";
import type { EditPlan, EditSlot } from "./types";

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
