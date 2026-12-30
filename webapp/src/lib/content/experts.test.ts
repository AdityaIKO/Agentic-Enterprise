import "./test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import { seedStore } from "../seed";
import { load, transact } from "../store";
import { platformById, type LangId, type PlatformId } from "../agents/content";
import { fit, fitScenes, GOES, mislabelled, partsOf, saysOf, scenesOf, type Scene, type Sight } from "./scenes";
import { groups, lookAt, moments, see, unseen, SIGHT_RULE } from "./sight";
import { planEdit } from "./edit";
import { hookFor, hookText, skipFor } from "./copy";
import { requestChanges } from "./day";
import { lineProduct } from "./lines";
import { contentSettings, makeBrief } from "./plan";
import { openingLines, wishes } from "./covers";
import { recentPosts, pastLines, shownOn } from "./recall";
import { options, settle, think } from "./idea";
import { copyBrief, saidBefore, whyNot, writeCopy } from "./writer";
import { complianceReview, dayCaption, pictureReview, postCaption, holds, fixesFor } from "./review";
import { ruleChecks } from "../agents/linguist";
import type { ContentAsset, ContentDay, EditSlot, Render } from "./types";

const D = "2027-03-10", S = (scenes: Scene[], o: Partial<Sight> = {}): Sight => ({ at: "2027-01-01T00:00:00Z", model: "m", rule: SIGHT_RULE, shows: scenes.join(" and "), scenes, open: 3, ...o });
const A = (id: string, shot: ContentAsset["shot"], o: Partial<ContentAsset> = {}): ContentAsset => ({ id, kind: "image", file: `assets/${id}`, original: id, bytes: 1, sha256: id, line: "coconut", shot, note: "", rights: true, uploadedAt: "2026-01-01T00:00:00Z", source: "upload", quality: { flags: [], level: "good" }, w: 1500, h: 2000, used: [], ...o });
const clip = (id: string, shot: ContentAsset["shot"], m: [number, Scene[], boolean?, number?][], o: Partial<ContentAsset> = {}): ContentAsset => A(id, shot, { kind: "video", w: 1080, h: 1920, duration: 8, sight: S([...new Set(m.flatMap((x) => x[1]))], { moments: m.map(([t, scenes, clear = true, open = 2]) => ({ t, scenes, clear, open })) }), ...o });
const seed = (lib: ContentAsset[]) => { const s = seedStore(); s.inquiries = []; s.contentDays = []; s.contentAssets = lib; return s; };
const save = (s: ReturnType<typeof seed>) => transact((st) => { st.contentDays = structuredClone(s.contentDays); st.contentAssets = structuredClone(s.contentAssets); st.settings = structuredClone(s.settings); st.inquiries = []; });
/** A model that gives the prepared answers, one after the other. */
const model = (...answers: unknown[]) => { const asked: { system: string; user: string }[] = []; return { asked, cfg: { baseUrl: "http://x", apiKey: "", model: "m", reviewModel: "r", priceInPerM: 0, priceOutPerM: 0, timeoutMs: 1000 } as never, transport: (async (_c: unknown, _m: string, system: string, user: string) => { asked.push({ system, user }); return { text: JSON.stringify(answers[Math.min(asked.length, answers.length) - 1]) }; }) as never }; };

test("what a picture shows decides, not its label; a corrected label counts again", () => {
  const box = A("b", "lab", { sight: S(["boxes"]) }); assert.deepEqual(scenesOf(box), ["boxes"]); assert.equal(fit("report", box), 0, "boxes under words about the lab"); assert.ok(mislabelled(box)); assert.equal(fit("report", A("x", "lab")), 3, "nobody has looked: the label counts");
  const fixed = { ...box, shotFixed: "2027-02-01T00:00:00Z" }; assert.equal(fit("report", fixed), 3); assert.ok(!mislabelled(fixed));
  const table: [string, Scene, boolean][] = [["burn", "glow", true], ["burnMax", "glow", true], ["burn", "boxes", false], ["burn", "charcoal", false], ["burn", "container", false], ["ash", "glow", true], ["ash", "boxes", false], ["report", "lab", true], ["report", "charcoal", true], ["report", "container", false], ["tested", "boxes", false], ["one", "container", true], ["one", "glow", false], ["port", "container", true], ["from", "raw", true], ["from", "container", false], ["size", "charcoal", true], ["size", "container", false]];
  for (const [w, sc, ok] of table) assert.equal(fitScenes(w, [sc]) >= GOES, ok, `${w} over ${sc}`); for (const w of ["burn", "ash", "report", "one", "from", "size", "long", "energy", "port"]) assert.equal(fitScenes(w, ["place"]), 0, `an empty room says nothing about ${w}`);
  assert.match(saysOf(A("g", "ember", { sight: S(["glow"], { shows: "Three glowing cubes." }) })), /^Three glowing cubes\. Good for words about: burning and heat, ash/);
});

test("clips: only the clear seconds are used, and the ones that show what the words say", () => {
  const c = clip("c", "process", [[1, ["place"], false, 0], [3, ["making"]], [5, ["glow"], true, 3], [7, ["glow"], true, 3]]); assert.deepEqual(partsOf(c).map((p) => [p.from, p.to, p.scenes[0]]), [[2, 4, "making"], [4, 7.9, "glow"]]);
  assert.deepEqual(partsOf(clip("r", "lab", [[1, ["place"], false, 0], [4, ["place"], false, 0]])), [], "nothing clear in it"); assert.deepEqual(partsOf(A("n", "ember", { kind: "video", duration: 5 })).map((p) => [p.from, p.to]), [[0.4, 4.9]], "not looked at: the whole clip");
  assert.deepEqual([moments(15).length, moments(2).length, moments(90).length], [10, 3, 10]);
});

const V = (id: string, sc: Scene[], o: Partial<ContentAsset> = {}) => clip(id, "product", [[1, sc], [3, sc], [5, sc], [7, sc]], o), words = (x: EditSlot) => `${x.about ?? "-"}:${x.assetId}`;
test("the editor: every line stands on a picture that shows it, a line without a picture is left out, an empty room is never used", () => {
  const lib = [V("glow", ["glow"]), V("cube", ["charcoal"]), V("box", ["boxes"]), V("ship", ["container"]), clip("room", "lab", [[1, ["place"], true, 0], [4, ["place"], true, 0], [7, ["place"], true, 0]])], s = seed(lib), p = lineProduct("coconut", s.products), by = new Map(lib.map((a) => [a.id, a]));
  for (const [angle, hook] of [["burn", "burn"], ["quality", "report"], ["packing", "one"], ["question", "ash"]] as const) for (const pl of ["ig-reel", "tiktok", "yt-short", "ig-feed", "linkedin"] as PlatformId[]) for (const v of ["A", "B"] as const) {
    const d = { ...makeBrief(s, D, "x", { line: "coconut", angle }) }; d.params = { ...d.params, words: skipFor(angle, p, D, hook), hookSkip: 0 }; const plan = planEdit(d, p, pl, v, lib), at = `${angle} ${pl} ${v}: ${plan.slots.map(words).join(" ")}`;
    assert.equal(plan.slots[0].about, hook); for (const x of plan.slots.filter((y) => y.about)) assert.ok(fit(x.about!, by.get(x.assetId!)!) >= GOES, at); assert.ok(plan.slots.every((x) => x.assetId !== "room"), at);
  }
  const noShip = lib.filter((a) => !["ship", "box"].includes(a.id)), d = { ...makeBrief(s, D, "x", { line: "coconut", angle: "burn" }) }, plan = planEdit(d, p, "ig-reel", "A", noShip); assert.ok(plan.slots.every((x) => x.about !== "moq"), "no container in the library: nothing is said about containers");
  const own = planEdit({ ...d, footage: { ids: ["room"], mode: "plus", by: "owner", at: "" } }, p, "ig-reel", "A", lib); assert.ok(own.slots.some((x) => x.assetId === "room"), "what the owner chose is used");
  assert.ok(planEdit(d, p, "tiktok", "A", lib).slots.every((x) => !/shisha/i.test(x.text.join())), "TikTok does not allow the word"); assert.ok(planEdit(d, p, "ig-reel", "A", lib).slots.some((x) => /shisha/i.test(x.text.join())));
});

test("a photo with a stamp or another name on it is never chosen by the team, only by the owner", () => {
  const seen = (o: object) => ({ sight: S(["container"]), vision: { at: "", model: "m", watermark: false, foreignLogo: false, blurry: false, notes: "", rule: 9, ...o } }), lib = [A("street", "loading", { ...seen({ watermark: true }), w: 2000, h: 3000 }), A("rival", "loading", seen({ foreignLogo: true })), A("ours", "loading", seen({ })), A("ours2", "loading", seen({}))], s = seed(lib), p = lineProduct("coconut", s.products);
  for (const avoid of [undefined, ["ours"], ["ours", "ours2"]]) for (const pl of ["ig-reel", "ig-feed", "linkedin"] as PlatformId[]) { const d = makeBrief(s, D, "x", { line: "coconut", angle: "question" }); d.params = { ...d.params, avoid, words: skipFor("question", p, D, "moq") }; assert.ok(planEdit(d, p, pl, "A", lib).slots.every((x) => !["street", "rival"].includes(x.assetId ?? "")), `${pl} ${avoid}`); }
  assert.ok(planEdit({ ...makeBrief(s, D, "x", { line: "coconut", angle: "question" }), footage: { ids: ["street"], mode: "only", by: "owner", at: "" } }, p, "ig-reel", "A", lib).slots.some((x) => x.assetId === "street"));
});
test("a finished post keeps the headline of its picture in the caption, and a remark of the owner is kept with the post", () => {
  const s = seed([A("g", "ember", { sight: S(["glow"]) }), A("k", "packing", { sight: S(["boxes"]) })]), p = lineProduct("coconut", s.products), d = makeBrief(s, D, "x", { line: "coconut", angle: "burn" }), on = hookFor("burn", p, D, d.params.words ?? 0), first = (x: ContentDay) => postCaption(x, p, platformById("linkedin")).split("\n")[0], was = first(d), drift = (status: ContentDay["status"], about?: string): ContentDay => ({ ...d, status, chosen: "V", params: { ...d.params, words: (d.params.words ?? 0) + 1 }, versions: [{ id: "V", variant: "A", round: 1, score: 1, createdAt: "", reviews: [], renders: [{ platform: "linkedin", file: "x", kind: "image", plan: { lang: "en", platform: "linkedin", slots: [{ role: "hook", start: 0, dur: 0, text: [hookText(on, p, "en")], ...(about ? { about } : {}) }] } as never }] }] });
  assert.notEqual(first(drift("changes")), was, "while a new cut is made its own words count"); for (const x of [drift("approved"), drift("awaiting-owner", on), drift("done")]) assert.equal(first(x), was);
  const w = drift("awaiting-owner", on); s.contentDays = [w]; requestChanges(s, w.id, "other words please"); assert.deepEqual(w.feedback, ["other words please"]); assert.equal(w.status, "changes");
});

test("numbers on a still picture fit the picture; hashtags are no numbers and a heat value is no price", () => {
  const lib = [A("k", "packing", { sight: S(["boxes", "container"]) }), A("g", "ember", { sight: S(["glow"]) })], s = seed(lib.map((a) => ({ ...a, line: "mixed" as const }))), p = lineProduct("mixed", s.products), one = (hook: string, angle: ContentDay["angle"]) => { const d = makeBrief(s, D, "x", { line: "mixed", angle }); d.params.words = skipFor(angle, p, D, hook as never); return { d, slot: planEdit(d, p, "ig-feed", "A", s.contentAssets!).slots[0] }; };
  const box = one("one", "packing"); assert.equal(box.slot.assetId, "k"); assert.ok(box.slot.facts!.length >= 1 && box.slot.facts!.every((f) => !/burn|kcal/.test(f.join(" "))), JSON.stringify(box.slot.facts)); const glow = one("burn", "burn"); assert.equal(glow.slot.assetId, "g"); assert.ok(glow.slot.facts!.some((f) => /burn time/.test(f.join(" "))));
  const r = (["ig-feed", "tiktok", "linkedin"] as const).map((platform) => ({ platform, file: "x", kind: "image", plan: { platform, slots: [box.slot] } as never }) as Render); assert.ok(complianceReview(r, "A", box.d, p, s.settings).pass, complianceReview(r, "A", box.d, p, s.settings).notes.join()); assert.ok(!complianceReview(r, "A", { ...box.d, own: { tiktok: "Only 210 USD per ton" } }, p, s.settings).pass);
  for (const l of ["ar", "tr", "de"] as const) for (const pl of ["tiktok", "linkedin", "ig-feed", "fb-feed"] as const) assert.deepEqual(ruleChecks(dayCaption(box.d, p, l, platformById(pl)), l, platformById(pl), dayCaption(box.d, p, "en", platformById(pl)), s.settings).filter((x) => !x.ok), [], `${l} ${pl}`);
  const weak = [A("only", "ember", { sight: S(["glow"]), quality: { flags: ["A little soft"], level: "warn" } }), A("b1", "packing", { sight: S(["boxes"]) }), A("b2", "packing", { sight: S(["boxes"]) })].map((a) => ({ ...a, line: "mixed" as const })); assert.equal(planEdit({ ...glow.d, params: { ...glow.d.params, avoid: ["only"] } }, p, "ig-feed", "A", weak).slots[0].assetId, "only", "a soft picture that fits beats a sharp one that does not");
});

test("the picture expert on the board: a first picture that shows something else holds the post, the owner's own pick is only mentioned", () => {
  const lib = [A("box", "lab", { sight: S(["boxes"]) }), A("glow", "ember", { sight: S(["glow"]) }), A("tag", "packing")], r = (platform: PlatformId, id: string, about: string): Render => ({ platform, file: "x", kind: "image", plan: { platform, w: 1, h: 1, slots: [{ role: "hook", assetId: id, start: 0, dur: 0, still: true, about, text: ["Words"] }] } as never });
  const rv = pictureReview([r("ig-feed", "box", "report"), r("fb-feed", "glow", "burn"), r("linkedin", "tag", "burn")], "A", lib); assert.ok(!rv.pass); assert.match(rv.notes.join("|"), /Instagram feed post: the first picture shows boxes or sacks, the words say "Words"/); assert.deepEqual(Object.keys(holds({ renders: [r("ig-feed", "box", "report"), r("fb-feed", "glow", "burn")], reviews: [pictureReview([r("ig-feed", "box", "report"), r("fb-feed", "glow", "burn")], "A", lib)] }).held), ["ig-feed"]);
  assert.ok(pictureReview([r("ig-feed", "box", "report")], "A", lib, ["box"]).pass); assert.match(rv.notes.join("|"), /was not looked at yet/);
  const v = { id: "V", variant: "A" as const, round: 1, score: 1, createdAt: "", renders: [r("ig-feed", "box", "report")], reviews: [{ role: "Visual check" as const, variant: "A" as const, score: 1, pass: false, notes: [], checks: [{ id: "box:match", ok: false, level: "fail" as const, note: "" }] }] }; assert.deepEqual(fixesFor(v, lib, { pace: 1 } as never).revise.avoid, ["box"], "the director sends it back with another picture");
});

test("looking at files: photos four at a time, a clip in moments; what comes back is checked; the library remembers it", async () => {
  const ep = { baseUrl: "http://x", model: "vision", apiKey: "" }, sent: number[] = [], eyes = (reply: (n: number) => unknown) => ({ ep, photo: async () => Buffer.from("x"), frame: async () => Buffer.from("x"), sharpness: async () => 30, fetch: (async (_: string, o: { body?: unknown }) => { const n = (String(o.body).match(/image_url"/g) ?? []).length / 2; sent.push(n); return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify(reply(n)) } }] }) }; }) as never });
  const all = (n: number, x: object = {}) => ({ pictures: Array.from({ length: n }, (_, i) => ({ n: i + 1, scenes: ["glow", "nonsense"], clear: true, open: 9, watermark: false, foreign_logo: false, shows: "Glowing cubes", ...x })), whole: "Glowing cubes on a grate" });
  const lib = [...["1", "2", "3", "4", "5"].map((id) => A(id, "ember")), A("v", "ember", { kind: "video", duration: 6 }), A("m", "other", { kind: "music" }), A("old", "ember", { archived: true })]; assert.deepEqual(groups(unseen(lib)).map((g) => g.length), [1, 4, 1]);
  const one = await lookAt([lib[0]], eyes((n) => all(n))); assert.ok(Array.isArray(one)); assert.deepEqual([one[0].sight.scenes, one[0].sight.open, one[0].vision.blurry], [["glow"], 3, false]);
  const c = await lookAt([lib[5]], eyes((n) => ({ ...all(n), pictures: all(n).pictures.map((x, i) => (i ? x : { ...x, clear: false, scenes: ["place"] })) }))); assert.ok(Array.isArray(c)); assert.equal(c[0].sight.moments!.length, 4); assert.equal(c[0].sight.moments![0].clear, false); assert.deepEqual(c[0].sight.scenes, ["glow"]); assert.equal(c[0].sight.shows, "Glowing cubes on a grate");
  assert.deepEqual(await lookAt([lib[5]], eyes(() => ({ pictures: [] }))), [], "no answer is no verdict"); assert.ok("skipped" in (await lookAt([lib[0]], { ep: null })));
  const s = seed(lib); save(s); sent.length = 0; const r = await see(eyes((n) => all(n))); assert.deepEqual([r.seen, r.left], [6, 0]); assert.deepEqual([...sent].sort(), [1, 4, 4]); assert.ok(load().contentAssets!.filter((a) => !a.archived && a.kind !== "music").every((a) => a.sight?.scenes[0] === "glow" && a.vision)); sent.length = 0; await see(eyes((n) => all(n))); assert.equal(sent.length, 0, "every file once");
  const w = wishes(seed([V("glow", ["glow"]), V("cube", ["charcoal"]), V("cube2", ["charcoal"])])); assert.deepEqual(w.map((x) => x.line), ["coconut"]); assert.ok(w[0].missing.includes("a container being loaded") && !w[0].missing.includes("the charcoal close up"));
});

const past = (date: string, angle: ContentDay["angle"], slots: Partial<EditSlot>[], o: Partial<ContentDay> = {}): ContentDay => { const s = seedStore(), d = makeBrief(s, date, "x", { line: "coconut", angle, slot: o.slot }); return { ...d, platforms: [{ platform: "ig-reel", time: "16:00" }], status: "done", versions: [{ id: "V", variant: "A", round: 1, score: 1, reviews: [], createdAt: "", renders: [{ platform: "ig-reel", file: "x", kind: "video", plan: { platform: "ig-reel", slots: slots.map((x) => ({ role: "body", start: 0, dur: 2, text: [], ...x })) } as never }] }], chosen: "V", published: { "ig-reel": { t: "", id: "1" } }, ...o }; };
test("memory: the posts of two weeks, and the seconds people saw in seven days are not cut in again while there are others", () => {
  const s = seed([V("a", ["glow"], { duration: 12, sight: S(["glow"], { moments: [1, 3, 5, 7, 9, 11].map((t) => ({ t, scenes: ["glow"], clear: true, open: 3 })) }) }), V("b", ["charcoal"])]); s.contentDays = [past("2027-03-08", "burn", [{ assetId: "a", start: 0.4, dur: 4 }]), past("2027-03-01", "burn", [{ assetId: "b" }]), past("2027-02-01", "burn", [{ assetId: "b" }])];
  const d = makeBrief(s, D, "x", { line: "coconut", angle: "burn" }), seen = shownOn(s, d, "ig-reel"); assert.deepEqual(seen.map((x) => [x.id, x.from, x.to]), [["a", 0.4, 4.4]]); assert.deepEqual(shownOn(s, d, "yt-short"), [], "another social media, other people");
  const p = lineProduct("coconut", s.products); d.params.words = skipFor("burn", p, D, "burn"); const plan = planEdit(d, p, "ig-reel", "A", s.contentAssets!, d.params, { hard: new Set(), soft: new Set(), seen }); assert.ok(plan.slots.filter((x) => x.assetId === "a" && x.role !== "end")[0].start >= 4.4, `another part of the clip (${plan.slots.map((x) => `${x.assetId}@${x.start}`)})`);
  const l = recentPosts(s, D); assert.deepEqual(l.map((x) => x.date), ["2027-03-08", "2027-03-01"]); assert.match(pastLines(l)[0], /^2027-03-08: Coconut shisha charcoal, burn test, headline ".+", first picture: glow/);
});

test("the opening line: words a free picture stands behind, and not the ones shown lately", () => {
  const s = seed([V("g1", ["glow"]), V("g2", ["glow"]), V("k", ["container"])]), cfg = contentSettings(s), l = openingLines(s, D, "coconut", "question", ["ig-reel", "ig-feed"]); assert.ok(["ash", "burn"].includes(l[0].hook), "one container is not enough for reel and feed post, two glowing clips are"); assert.equal(l.find((x) => x.hook === "moq")!.stock, 0.5); void cfg;
  s.contentDays = [past("2027-03-01", "question", [{ assetId: "zz" }])]; const p = lineProduct("coconut", s.products); s.contentDays[0].params.words = skipFor("question", p, "2027-03-01", l[0].hook); assert.notEqual(openingLines(s, D, "coconut", "question", ["ig-reel", "ig-feed"])[0].hook, l[0].hook);
});

test("the idea maker: chooses only from what can be made, keeps to what the owner asked for, and without a model the rules decide", async () => {
  const lib = [V("g1", ["glow"]), V("g2", ["glow"]), V("c1", ["charcoal"]), V("c2", ["charcoal"]), ...["w1", "w2", "w3"].map((id) => V(id, ["charcoal"], { line: "mixed" }))], s = seed(lib); s.settings.content = { ...contentSettings(s), platforms: ["ig-reel", "ig-feed"], perDay: 1 }; s.contentDays = [makeBrief(s, D, "x")]; save(s); const id = s.contentDays[0].id, list = options(load(), load().contentDays![0]);
  assert.ok(list.length >= 2 && list.every((x) => x.lines.length && x.lines.every((l) => l.free >= 2))); assert.ok(!list.some((x) => x.angle === "packing"), "no container in the library: no post about containers");
  const n = list.findIndex((x) => x.line !== s.contentDays![0].line || x.angle !== s.contentDays![0].angle), to = list[n], m = model({ idea: n + 1, line: to.lines.at(-1)!.hook, order: ["lab", "nonsense", "burn"], why: "New to the readers.", note: "Tell them how to look at it." });
  const remake = (st: ReturnType<typeof load>, d: ContentDay, x: { line: ContentDay["line"]; angle: ContentDay["angle"] }) => Object.assign(d, makeBrief(st, D, d.createdAt, x)); assert.equal(await think(id, { ...m, remake }), "model"); let d = load().contentDays![0]; assert.deepEqual([d.line, d.angle, hookFor(d.angle, lineProduct(d.line, load().products), D, d.params.words ?? 0)], [to.line, to.angle, to.lines.at(-1)!.hook]); assert.equal(d.idea!.why, "New to the readers."); assert.ok(!d.params.say!.includes("nonsense")); assert.match(m.asked[0].user, /Posted in the last two weeks[\s\S]*Ideas, the best by the rules first/); assert.equal(await think(id, m), null, "once");
  s.contentDays = [{ ...makeBrief(s, D, "x", { line: "mixed", angle: "close-up" }), asked: true }]; save(s); const only = options(load(), load().contentDays![0]); assert.deepEqual(only.map((x) => [x.line, x.angle]), [["mixed", "close-up"]]);
  s.contentDays = [makeBrief(s, D, "x")]; save(s); assert.equal(await think(id, { cfg: null }), "rules"); d = load().contentDays![0]; assert.equal(d.idea!.by, "rules");
  const bad = model({ idea: 99 }); s.contentDays = [makeBrief(s, D, "x")]; save(s); assert.equal(await think(id, { ...bad, remake }), "rules", "a wrong answer changes nothing");
});

test("before the edit: a headline no picture shows is changed, or the idea is; with the owner's pictures the words follow them", () => {
  const s = seed([V("g1", ["glow"]), V("g2", ["glow"]), V("g3", ["glow"])]); s.settings.content = { ...contentSettings(s), platforms: ["ig-reel", "ig-feed"] }; const p = lineProduct("coconut", s.products), d = makeBrief(s, D, "x", { line: "coconut", angle: "question" }); d.params.words = skipFor("question", p, D, "moq"); const r = settle(s, d); assert.match(r.text!, /No free picture shows "What is the minimum order\?"\. The headline is now/); assert.ok(["ash", "burn"].includes(hookFor("question", p, D, d.params.words ?? 0))); assert.deepEqual(settle(s, d), {}, "and now all is well");
  const k = makeBrief(s, D, "x", { line: "coconut", angle: "packing" }), t = settle(s, k); assert.ok(t.to && t.to.angle !== "packing"); assert.equal(settle(s, { ...k, asked: true }).to, undefined, "the owner asked for it");
  const own = { ...makeBrief(s, D, "x", { line: "coconut", angle: "packing" }), footage: { ids: ["g1"], first: "g1", mode: "only" as const, by: "owner", at: "" } }; assert.match(settle(s, own).text!, /Your pictures show something else/); assert.equal(fit(hookFor(own.angle, p, D, own.params.words ?? 0), s.contentAssets![0]) >= GOES, true);
});

test("the copywriter: its sentences are checked by rules and by a second reader; what fails keeps the fixed sentences", async () => {
  const s = seed([V("g1", ["glow"])]), p = lineProduct("coconut", s.products), d = makeBrief(s, D, "x", { line: "coconut", angle: "burn" }), en = "A coal that lasts through the whole session means fewer trips to the kitchen. Watch how evenly it glows after the first minutes, that tells you how dense it is.", T: Record<string, string> = { en, ar: "الفحم الذي يدوم طوال الجلسة يعني تنقلات أقل إلى المطبخ. راقب انتظام توهجه بعد الدقائق الأولى، فهذا يخبرك بمدى كثافته.", tr: "Oturum boyunca dayanan bir kömür, mutfağa daha az gidip gelmek demektir. İlk dakikalardan sonra ne kadar düzgün yandığına bakın.", de: "Eine Kohle, die die ganze Sitzung hält, bedeutet weniger Wege in die Küche. Achten Sie darauf, wie gleichmäßig sie nach den ersten Minuten glüht." };
  for (const [l, t] of Object.entries(T)) assert.equal(whyNot(t, l as LangId, s.settings), null, l); const no: [string, RegExp][] = [["It burns for 3 hours and that is enough for a whole evening.", /number/], ["Our factory presses every cube with care and dries it slowly.", /factory/], ["This shisha coal lasts through the whole evening in every lounge.", /do not allow/], ["Discover the perfect coal for your lounge and your guests today!", /advertising/], ["Short.", /short/], ["The charcoal is certified and guaranteed to burn longer than others.", /guarantee|certif/i]]; for (const [t, re] of no) assert.match(whyNot(t, "en", s.settings) ?? "", re, t);
  const ok = { untrue: [], languages: [{ lang: "ar", score: 5, better: "" }, { lang: "tr", score: 3, better: "" }, { lang: "de", score: 3, better: "Eine Kohle, die eine ganze Sitzung lang hält, erspart Ihnen Wege in die Küche. Achten Sie darauf, wie gleichmäßig sie nach den ersten Minuten glüht." }] }, m = model(T, ok), c = await writeCopy(d, p, s.settings, { ...m, shows: ["Glowing cubes"], before: ["The last text."] });
  assert.deepEqual([c.by, Object.keys(c.lines).sort()], ["model", ["ar", "de", "en"]]); assert.match(c.lines.de!, /erspart Ihnen/); assert.match(c.notes.join("|"), /Türkçe: fixed sentences \(scored 3 of 5\)/); assert.match(m.asked[0].user, /Glowing cubes[\s\S]*The last text/); assert.match(m.asked[1].user, /burn time: 2–3 h/);
  const day = { ...d, copy: c }, cap = postCaption(day, p, platformById("ig-feed")); assert.ok(cap.includes(en) && cap.includes(c.lines.ar!) && !cap.includes(T.tr)); assert.ok(!postCaption({ ...day, params: { ...d.params, words: (d.params.words ?? 0) + 1 } }, p, platformById("ig-feed")).includes(en), "another headline: the old sentences do not fit any more"); assert.equal(postCaption({ ...day, own: { "ig-feed": "Mine" } }, p, platformById("ig-feed")), "Mine");
  const lie = model(T, { untrue: ["the coal lasts through the whole session"], languages: [] }, T, ok), r = await writeCopy(d, p, s.settings, lie); assert.equal(r.by, "model"); assert.match(lie.asked[2].user, /was refused, this is not in the facts/); const twice = await writeCopy(d, p, s.settings, model(T, { untrue: ["x"], languages: [] })); assert.equal(twice.by, "rules"); assert.deepEqual(twice.lines, {}); assert.equal((await writeCopy(d, p, s.settings, { cfg: null })).by, "rules");
  assert.equal(copyBrief(d, p).hook, hookFor("burn", p, D, d.params.words ?? 0)); assert.deepEqual(saidBefore([{ ...day, id: "other", status: "done" }], d.id, () => p), [en]);
});
