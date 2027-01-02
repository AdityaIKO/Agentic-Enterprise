import "./test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import { besideIt, closedFor, coverOf, freshWords, network, repeatNote, repeats, runway, whereabouts } from "./covers";
import { analyseTopics, contentSettings, defaultContentSettings, makeBrief } from "./plan";
import { planEdit } from "./edit";
import { lineProduct } from "./lines";
import { dayTexts } from "./copy";
import { assetReview, holds } from "./review";
import { seedStore } from "../seed";
import type { ContentAsset, ContentDay, EditPlan, Render } from "./types";
import type { PlatformId } from "../agents/content";

const T = "2027-03-10", asset = (id: string, shot: ContentAsset["shot"], o: Partial<ContentAsset> = {}): ContentAsset => ({ id, kind: "image", file: `assets/${id}`, original: id, bytes: 1, sha256: id, line: "coconut", shot, note: "", rights: true, uploadedAt: "2026-01-01T00:00:00Z", source: "upload", quality: { flags: [], level: "good" }, w: 1500, h: 2000, used: [], ...o });
const day = (date: string, platforms: PlatformId[], covers: string | Record<string, string>, o: Partial<ContentDay> = {}): ContentDay => ({ id: `CD-${date}${(o.slot ?? 1) > 1 ? `-${o.slot}` : ""}`, date, line: "coconut", angle: "burn", title: "", why: [], platforms: platforms.map((platform) => ({ platform, time: "16:00" })), langs: ["en"], screenLang: "en", seconds: 15, needs: [], status: "done", createdAt: "", log: [], feedback: [], params: { pace: 1, brightness: 0, textScale: 1, music: true }, packaged: {}, chosen: "V",
  versions: [{ id: "V", variant: "A", round: 1, reviews: [], score: 1, createdAt: "", renders: platforms.map((platform) => ({ platform, file: "x", kind: "video", plan: { platform, slots: [{ role: "hook", assetId: typeof covers === "string" ? covers : covers[platform], start: 0, dur: 2, text: ["x"] }] } as unknown as EditPlan }) as Render) }], published: Object.fromEntries(platforms.map((p) => [p, { t: `${date}T09:00:00Z`, id: `${date}${p}` }])), ...o }) as ContentDay;
const st = (days: ContentDay[], lib = [asset("a", "ember"), asset("b", "ember"), asset("c", "product")]) => ({ contentDays: days, contentAssets: lib, settings: { content: { coverDays: 0 } } }), fresh = (p: PlatformId, s: ReturnType<typeof st>, d = day(T, [p], "a", { status: "brief", versions: [], published: {} })) => [...closedFor(s, d, p, T).ids].sort();

test("a picture rests before it opens a post on the same social media again: seven days, or for ever when the owner says so; other social media are not affected", () => {
  const week = (n: number, p: PlatformId = "ig-reel") => { const s = { contentDays: [day(new Date(Date.parse(T) - n * 86400000).toISOString().slice(0, 10), ["ig-reel"], "a")], contentAssets: [asset("a", "ember")] }, c = closedFor(s, day(T, [p], "b", { status: "brief", versions: [], published: {} }), p, T); return [[...c.ids], [...c.before]]; };
  assert.deepEqual([week(1), week(6), week(7), week(60)], [[["a"], []], [["a"], []], [[], ["a"]], [[], ["a"]]], "after a week it may come back, but others come first"); assert.deepEqual(week(3, "yt-short"), [[], []]);
  const old = "2026-06-01", s = st([day(old, ["ig-reel", "fb-feed"], { "ig-reel": "a", "fb-feed": "b" }), day("2027-03-05", ["ig-story-video"], "c")]);
  assert.deepEqual(fresh("ig-feed", s), ["a", "c"]); assert.deepEqual(fresh("fb-reel", s), ["b"]); assert.deepEqual(fresh("yt-short", s), []); assert.deepEqual(fresh("ig-story-video", s), ["c"], "a story may show what was a reel nine months ago"); assert.deepEqual(fresh("ig-reel", st([day("2027-02-01", ["ig-story-video"], "c")])), [], "a story from five weeks ago is forgotten");
  const twin = st([day(old, ["ig-reel"], "a")], [asset("a", "ember", { dhash: "ffff000000000000" }), asset("a2", "ember", { dhash: "fffe000000000000" }), asset("z", "ember", { dhash: "0000ffff00000000" })]); assert.deepEqual(fresh("ig-feed", twin), ["a", "a2"], "the same scene photographed twice counts as the same picture");
  assert.deepEqual([network("ig-story-video"), network("fb-reel"), network("linkedin")], ["ig", "fb", "linkedin"]);
});

test("what counts as shown: out, given to the owner, or still going out; not what was skipped, held back or never arrived", () => {
  const w = (o: Partial<ContentDay>, date = T) => whereabouts(day(date, ["ig-reel"], "a", { published: {}, ...o }), "ig-reel", T);
  assert.equal(w({ published: { "ig-reel": { t: "", id: "1" } } }, "2026-01-01"), "out"); assert.equal(w({ handed: { "ig-reel": "x" } }), "out"); assert.equal(w({ packaged: { "ig-reel": "x" } }), "out"); assert.equal(w({ status: "approved" }), "planned"); assert.equal(w({ status: "awaiting-owner" }), "planned"); assert.deepEqual([w({ status: "approved" }, "2027-03-09"), w({ status: "awaiting-owner" }, "2027-03-09"), w({ status: "approved" }, "2027-03-08")], ["planned", null, null], "an approved post of yesterday still goes out"); assert.equal(w({ status: "skipped" }), null); assert.equal(w({ held: { "ig-reel": "x" } }), null);
  assert.equal(w({ published: { "ig-reel": { t: "", error: "no" } }, packaged: { "ig-reel": "x" } }), "planned", "it may be sent again"); assert.equal(w({ published: { "ig-reel": { t: "", error: "no" } } }, "2027-03-01"), null, "it never went out: the picture is free");
});

test("the editor: another picture that goes with the words, a different one for the reel and the feed post; nothing new left: held back, not repeated", () => {
  const s = seedStore(), p = lineProduct("coconut", s.products)!, V = { kind: "video" as const, w: 1080, h: 1920, duration: 8 }, lib = [asset("e1", "ember", V), asset("e2", "ember", V), asset("e3", "burn-test", V), asset("p1", "product"), asset("p2", "product"), asset("k1", "packing", V)], d = { ...day(T, [], ""), angle: "burn" } as ContentDay, bar = (hard: string[], soft: string[] = []) => ({ hard: new Set(hard), soft: new Set(soft) });
  const open = (pl: PlatformId, b?: ReturnType<typeof bar>, l = lib, x = d) => planEdit(x, p, pl, "A", l, d.params, b).slots[0].assetId!; const first = open("ig-reel"); assert.notEqual(open("ig-reel", bar([first])), first); const two = open("ig-reel", bar(["e1", "e2"])); assert.equal(two, "e3", "it shows burning"); assert.notEqual(open("ig-reel", bar([], [first])), first, "a story takes another one while there is a choice"); assert.equal(open("ig-reel", bar(["e2", "e3", "p1", "p2"], ["e1"])), "e1", "and the same one when there is none");
  assert.ok(["e1", "e2", "e3"].includes(open("ig-reel", bar(["e1", "e2", "e3"]))), "a cube that does not burn does not answer how long it burns"); assert.notEqual(open("ig-reel", bar(["e1", "e2", "e3", "p1", "p2"])), "k1", "boxes do not answer a question about burning: the old one stays and is held back"); const pic = open("ig-feed"); assert.notEqual(open("ig-feed", bar([pic])), pic);
  assert.equal(open("ig-reel", bar(["e2"]), lib, { ...d, footage: { ids: ["e2", "e1"], first: "e2", mode: "only", by: "owner", at: "" } }), "e2", "the owner's own opening shot is not swapped, he is told instead");
  const closed = closedFor({ contentDays: [day("2026-12-27", ["ig-reel"], "e1")], contentAssets: lib, settings: { content: { coverDays: 0 } } }, d, "ig-reel", T); const why = repeatNote("ig-reel", "e1", closed)!; assert.match(why, /on Instagram already \(27 December\).*Add new photos/); assert.equal(repeatNote("ig-reel", "e2", closed), undefined);
  const R = (platform: PlatformId, id: string, repeat?: string): Render => ({ platform, file: "x", kind: "video", plan: { platform, slots: [{ role: "hook", assetId: id, start: 0, dur: 1, text: [] }], repeat } as unknown as EditPlan }); const made = [R("ig-reel", "e1"), R("fb-reel", "e2")]; const b = besideIt(made, "ig-feed", lib); assert.deepEqual([[...b.never], [...b.rather]], [["e1"], []]); assert.deepEqual([...besideIt(made, "ig-story-video", lib).rather], ["e1"]); assert.match(repeatNote("ig-feed", "e1", { ids: new Set(), when: new Map(), before: new Set() }, b.never)!, /same picture as the other Instagram post/);
  const rs = [R("ig-reel", "e1", why), R("fb-reel", "e2")], h = holds({ renders: rs, reviews: [assetReview(rs, "A", lib, T)] }); assert.match(h.held["ig-reel"]!, /on Instagram already/); assert.equal(h.held["fb-reel"], undefined); assert.equal(h.all, undefined);
});

test("a finished post that would repeat a picture is found: earlier ones win, later ones are made again", () => {
  const a = day(T, ["ig-reel", "fb-reel"], "a", { status: "approved", published: {} }), b = day(T, ["ig-reel", "fb-reel"], { "ig-reel": "a", "fb-reel": "b" }, { slot: 2, status: "approved", published: {} }), s = st([b, a]); assert.deepEqual(repeats(s, a, T), []); assert.deepEqual(repeats(s, b, T), ["ig-reel"]); assert.deepEqual(repeats(st([day("2026-12-01", ["ig-feed"], "a"), a]), a, T), ["ig-reel"]);
  assert.deepEqual(repeats(st([day("2026-12-01", ["ig-feed"], "a"), { ...a, published: { "ig-reel": { t: "", id: "1" } } }]), { ...a, published: { "ig-reel": { t: "", id: "1" } } }, T), [], "what is out is out");
});

test("ideas and words: products with new pictures come first, the headline of the last weeks is not used again, and the owner hears how long the pictures last", () => {
  const s = seedStore(); s.inquiries = []; s.settings.content = { ...defaultContentSettings(), seasons: [], coverDays: 0, platforms: ["ig-reel", "ig-feed"], autopilot: { at: "", by: "o" } }; const L = (line: ContentAsset["line"], n: number) => Array.from({ length: n }, (_, i) => asset(`${line}${i}`, (["product", "ember", "burn-test", "packing", "loading", "lab", "process", "process"] as const)[i % 8], { line })); s.contentAssets = [...L("coconut", 8), ...L("sawdust", 8)];
  s.contentDays = s.contentAssets.filter((a) => a.line === "coconut").map((a, i) => day(`2026-0${1 + (i % 6)}-1${i % 9}`, ["ig-reel"], a.id)); const top = analyseTopics(s, T); assert.equal(top[0].line, "sawdust"); assert.match(top.find((c) => c.line === "coconut")!.why.join(), /All its pictures have opened a post lately/); assert.equal(makeBrief(s, T, "x").line, "sawdust");
  const pr = lineProduct("coconut", s.products)!, was = day("2027-03-08", ["ig-reel"], "x"), said = dayTexts("burn", pr, "en", was.date, 0).hook; s.contentDays = [was]; for (const date of [T, "2027-03-11", "2027-03-12", "2027-03-13"]) assert.notEqual(dayTexts("burn", pr, "en", date, freshWords(s, date, "coconut", "burn")).hook, said, date);
  s.contentDays = [day("2027-03-01", ["ig-reel"], "coconut0")]; assert.deepEqual(runway(s, contentSettings(s).platforms, 2, T), { net: "Instagram", left: 15, days: 3, rest: 0 }); assert.equal(runway(s, ["wa-status"], 2, T), null); assert.equal(coverOf(undefined), undefined);
});
