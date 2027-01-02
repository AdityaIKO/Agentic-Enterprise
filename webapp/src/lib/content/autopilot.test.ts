import { TEST_DIR } from "./test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { seedStore } from "../seed";
import { load, save, transact, propose } from "../store";
import { makeBrief, contentSettings, defaultContentSettings } from "./plan";
import { againOf, sendAgain, applyAutopilot, ensureBrief, extraPost, contentTick, dayFor, daysOn, dayNow, decideDay, handList, handZip, localDate, markPosted, outlet, plannedOut, planWords, earlierYes, release, seenToday } from "./day";
import { atClock, whenOut } from "./late";
import { mac, stayAwake } from "./awake";
import { forOwner, handDue } from "./byhand";
import { holds } from "./review";
import { outcome } from "./learn";
import { lookAtFinal, visualReview } from "./board";
import { usable, stock } from "./assets";
import { canAuto, NET, TWIN } from "./channels";
import { linkedinDaysLeft, littleText, postLinkedIn, postYouTube, PostError, readSocial, saveSocial, connections, SOCIAL_FILE, type Http } from "./social";
import { sendOut } from "./publish";
import { PLATFORMS, type PlatformId } from "../agents/content";
import type { Check, ContentAsset, ContentDay, Render, Review, Role } from "./types";
import type { Store } from "../types";

const asset = (id: string, shot: ContentAsset["shot"], o: Partial<ContentAsset> = {}): ContentAsset => ({ id, kind: "image", file: `assets/${id}`, original: id, bytes: 1, sha256: id, line: "coconut", shot, note: "", rights: true, uploadedAt: "2026-01-01T00:00:00Z", source: "upload", quality: { flags: [], level: "good" }, w: 1500, h: 2000, used: [], ...o });
const LIB = () => [asset("p1", "product"), asset("p2", "product"), asset("e1", "ember"), asset("e2", "burn-test"), asset("k1", "packing"), asset("l1", "loading"), asset("b1", "lab")];
const D = "2027-03-10", at = (hhmm: string, date = D) => new Date(`${date}T${hhmm}:00+07:00`), ALL = { meta: true, youtube: true, linkedin: true };
const render = (platform: PlatformId, file = `renders/x/${platform}.mp4`, cover = "p1"): Render => { const p = PLATFORMS.find((x) => x.id === platform)!; return { platform, file, kind: p.kind, ...(p.kind === "video" ? { sound: "none" as const } : {}), plan: { platform, variant: "A", w: p.w, h: p.h, kind: p.kind, slots: [{ role: "hook", assetId: cover, start: 0, dur: 2, text: ["x"] }], lang: "en", seconds: 2, params: {} as never } }; };
const board = (...bad: (Partial<Check> & { role?: Role })[]): Review[] => [{ role: "Editor", variant: "A", score: 5, pass: true, checks: [], notes: [] }, ...bad.map(({ role = "Editor", ...c }) => ({ role, variant: "A" as const, score: 3, pass: false, notes: [], checks: [{ id: "x", ok: false, level: "fail" as const, note: "wrong", ...c }] }))];
/** A day that is edited and waits for its OK. */
function made(s: Store, slot: number, bad: Parameters<typeof board>[0][] = [], date = D): ContentDay {
  const d = makeBrief(s, date, `${date}T00:00:00Z`, { slot }), prop = propose(s, { agent: "Content studio agent", level: 2, title: "Post", summary: "", action: { type: "publish_content", data: { dayId: d.id } } });
  d.versions = [{ id: "V1F", variant: "A", round: 1, renders: d.platforms.map((p) => render(p.platform, undefined, LIB()[(slot - 1 + (date === D ? 0 : 3)) % 7].id)), reviews: board(...bad), score: 5, createdAt: "" }]; d.chosen = "V1F"; d.status = "awaiting-owner"; d.proposalId = prop.id; (s.contentDays ??= []).unshift(d); return d;
}
/** A store whose owner has given the standing OK, and a pretend outside world that writes down what it gets. */
function world(o: { autopilot?: boolean; fail?: (p: PlatformId, n: number) => Error | null } = {}) {
  if (!fs.existsSync(process.env.DATA_FILE!)) save(seedStore()); delete (globalThis as { __covers?: unknown }).__covers;
  transact((s) => { s.contentDays = []; s.proposals = []; s.contentAssets = LIB(); const c = defaultContentSettings(); s.settings.content = { ...c, briefTime: "23:59", editTime: "23:59", autoPost: c.platforms.filter(canAuto), ...(o.autopilot === false ? {} : { autopilot: { at: "", by: "owner" } }) }; });
  const sent: { p: PlatformId; day: string; t: string }[] = [], n = new Map<PlatformId, number>(); let clock = "";
  for (const p of PLATFORMS) { const f = path.join(process.env.MEDIA_DIR!, "renders/x", `${p.id}.mp4`); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, "x"); }
  outlet.connections = () => ALL; outlet.send = async (x) => { const k = (n.get(x.platform) ?? 0) + 1; n.set(x.platform, k); const e = o.fail?.(x.platform, k); if (e) throw e; sent.push({ p: x.platform, day: (x as { dayId?: string }).dayId ?? "", t: clock }); return { id: `${x.platform}-${k}`, url: "https://example.org/x" }; };
  const tick = async (t: string, date = D) => { clock = t; outlet.now = () => at(t, date).getTime(); await contentTick(at(t, date)); await new Promise((r) => setTimeout(r, 5)); };
  /** From one time to another in steps, as the scheduler does it. */
  const run = async (from: string, to: string, step = 5) => { for (let m = mins(from); m <= mins(to); m += step) await tick(hhmm(m)); };
  return { sent, tick, run, count: (p: PlatformId) => sent.filter((x) => x.p === p).length };
}
const mins = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3), hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

test("two posts a day: two different ideas, each for every channel, with its own times; settings from before get the Facebook reel once", () => {
  const s = seedStore(); s.contentDays = []; s.contentAssets = LIB(); const a = makeBrief(s, D, "x"); s.contentDays.unshift(a); const b = makeBrief(s, D, "x", { slot: 2 }); s.contentDays.unshift(b);
  assert.deepEqual([a.id, b.id, a.slot, b.slot], [`CD-${D}`, `CD-${D}-2`, undefined, 2]); assert.notEqual(`${a.line} ${a.angle}`, `${b.line} ${b.angle}`, "something else in the evening"); assert.ok(b.needs.every((n) => n.have >= n.min), "the second idea can be made from the library");
  assert.deepEqual(a.platforms.map((p) => p.platform).sort(), b.platforms.map((p) => p.platform).sort()); for (const p of a.platforms) assert.ok(mins(b.platforms.find((x) => x.platform === p.platform)!.time) - mins(p.time) >= 90, p.platform);
  assert.equal(dayFor(s, D)!.id, a.id, "the first post stays the first, whatever the order in the store"); assert.deepEqual(daysOn(s, D).map((d) => d.id), [a.id, b.id]); b.status = "awaiting-owner"; assert.equal(dayNow(s, D)!.id, b.id, "the one that waits for an answer is the one that is meant");
  s.settings.content = { ...defaultContentSettings(), perDay: undefined as never, platforms: ["ig-reel", "linkedin"] }; assert.deepEqual(contentSettings(s).platforms, ["ig-reel", "linkedin", "fb-reel", "fb-story-video"]); s.settings.content = { ...contentSettings(s), platforms: ["ig-reel"] }; assert.deepEqual(contentSettings(s).platforms, ["ig-reel"], "afterwards the owner's own choice counts");
  // what the first post shows comes last in the second one
  a.versions = [{ id: "V", renders: [render("ig-reel")], reviews: [], variant: "A", round: 1, score: 1, createdAt: "" }]; a.chosen = "V"; const second = usable(seenToday(s, b), { line: "coconut", today: D }).map((x) => x.id), first = usable(seenToday(s, a), { line: "coconut", today: D }).map((x) => x.id); assert.equal(second.at(-1), "p1"); assert.notEqual(first.at(-1), "p1");
  assert.deepEqual(stock([...LIB(), asset("old", "product", { used: [{ date: "2027-03-01", platform: "ig-feed" }] }), asset("no", "product", { rights: false })], D), { all: 8, fresh: 7 });
});

test("autopilot: a normal day posts each channel exactly twice, at least 90 minutes apart, and hands over what KCMAS cannot upload", async () => {
  const w = world(); transact((s) => { made(s, 1); made(s, 2); applyAutopilot(s, D); }); assert.ok(load().contentDays!.every((d) => d.status === "approved" && d.auto)); assert.ok(load().proposals.every((p) => p.status === "approved"));
  for (let m = 0; m < 24 * 60; m += 10) await w.tick(hhmm(m));
  const s = load(); for (const p of contentSettings(s).platforms.filter(canAuto)) { const l = w.sent.filter((x) => x.p === p); assert.equal(l.length, 2, p); assert.equal(new Set(l.map((x) => x.day)).size, 2, "two different posts"); assert.ok(mins(l[1].t) - mins(l[0].t) >= 90, p); }
  assert.deepEqual([w.count("tiktok"), w.count("wa-status")], [0, 0]); for (const d of daysOn(s, D)) { assert.equal(d.status, "done"); assert.ok(d.packaged.tiktok && d.packaged["wa-status"], "ready to post by hand"); assert.ok(fs.existsSync(path.join(process.env.MEDIA_DIR!, "packages", `${D}${d.slot ? "-2" : ""}`, "tiktok"))); assert.equal(outcome(d), null, "the standing OK is not a judgement to learn from"); }
  for (let m = 0; m < 60; m += 10) await w.tick(hhmm(m), "2027-03-11"); assert.equal(w.sent.length, contentSettings(s).platforms.filter(canAuto).length * 2, "nothing is sent again");
});

test("lid closed: what was slept through goes out on waking, also yesterday's, the second post keeps its distance; older posts stay unsent", async () => {
  const w = world(); transact((s) => { made(s, 1); made(s, 2); applyAutopilot(s, D); }); await w.tick("09:00"); assert.equal(w.sent.length, 0);
  await w.tick("20:10"); const acc = (a: string) => w.sent.filter((x) => x.p.startsWith(a)).length; assert.deepEqual([acc("ig-"), acc("fb-"), w.count("linkedin")], [1, 1, 1], "one per account at once"); await w.tick("20:20"); assert.equal(acc("ig-"), 1); await w.run("20:25", "20:55"); assert.deepEqual([w.count("ig-reel"), w.count("fb-feed"), w.count("ig-feed")], [1, 1, 1]); await w.run("21:00", "23:55"); assert.equal(w.count("ig-reel"), 2);
  for (const a of ["ig-", "fb-"]) { const l = w.sent.filter((x) => x.p.startsWith(a)).map((x) => mins(x.t)); assert.ok(l.every((m, i) => !i || m - l[i - 1] >= 15), `${a} ${l}`); }
  const w2 = world(); transact((s) => { made(s, 1); made(s, 2); applyAutopilot(s, D); }); await w2.tick("08:00", "2027-03-12"); assert.equal(w2.sent.length, 0, "old posts do not pour out"); const d = dayFor(load(), D)!; assert.match(d.held!["ig-reel"]!, /was not running/); assert.equal(d.status, "done");
});

test("approved late: both posts are out the same evening, and the page says beforehand at what time", async () => {
  const w = world({ autopilot: false }); transact((s) => { made(s, 1); made(s, 2); }); await w.run("15:00", "18:45", 15); assert.equal(w.sent.length, 0); transact((s) => { decideDay(s, `CD-${D}`, "approved"); decideDay(s, `CD-${D}-2`, "approved"); });
  const plan = plannedOut(load(), at("18:47").getTime()), auto = contentSettings(load()).platforms.filter(canAuto).length * 2; assert.equal(plan.length, auto); assert.equal(atClock(at("08:15", "2027-03-11").getTime(), at("18:47").getTime()), "tomorrow 08:15");
  await w.run("18:47", "23:00", 1); assert.equal(w.sent.length, auto, "everything, the same evening"); assert.deepEqual(w.sent.map((x) => `${x.p} ${x.day} ${x.t}`).sort(), plan.map((x) => `${x.platform} ${x.dayId} ${hhmm(new Date(x.at).getHours() * 60 + new Date(x.at).getMinutes())}`).sort(), "the times on the page are the times they go out");
  for (const p of ["ig-reel", "linkedin"] as const) { const t = w.sent.filter((x) => x.p === p).map((x) => mins(x.t)); assert.ok(t[1] - t[0] >= 45, `${p} ${t}`); } assert.equal(w.sent[0].day, `CD-${D}`, "the first post of the day goes first");
  assert.match(planWords(load(), undefined, at("23:00").getTime()), /^$/); assert.match(whenOut(plan, at("18:47").getTime()), /^The first one goes out within a minute, the last one at about \d\d:\d\d\. Keep the computer open until then\.$/);
});

test("the next morning: yesterday's pack goes out after a late OK, also what the autopilot could not send; what the owner posted himself and old posts stay", async () => {
  const N = "2027-03-11", morning = async (w: ReturnType<typeof world>, date = N) => { for (let m = 480; m <= 660; m += 5) await w.tick(hhmm(m), date); }, autos = () => contentSettings(load()).platforms.filter(canAuto);
  let w = world({ autopilot: false }); transact((s) => made(s, 1)); await w.tick("20:00"); await w.tick("08:00", N); transact((s) => decideDay(s, `CD-${D}`, "approved")); await morning(w); assert.equal(w.sent.length, autos().length);
  w = world(); transact((s) => { made(s, 1); applyAutopilot(s, D); }); await w.tick("09:00"); transact((s) => markPosted(s, `CD-${D}`, "linkedin", true)); await morning(w); assert.equal(w.sent.length, autos().length - 1); assert.equal(w.count("linkedin"), 0, "he posted that one"); assert.equal(dayFor(load(), D)!.held, undefined);
  w = world({ autopilot: false }); transact((s) => { made(s, 1); decideDay(s, `CD-${D}`, "approved"); s.proposals[0].decidedAt = at("20:00").toISOString(); }); await morning(w, "2027-03-20"); assert.equal(w.sent.length, 0, "ten days later nothing pours out"); assert.match(dayFor(load(), D)!.held!["ig-reel"]!, /was not running/);
  w = world({ autopilot: false }); transact((s) => { made(s, 1); decideDay(s, `CD-${D}`, "approved"); s.proposals[0].decidedAt = at("08:00", "2027-03-14").toISOString(); }); await morning(w, "2027-03-14"); assert.equal(w.sent.length, autos().length, "an OK given today counts, whatever the age of the post");
});

test("the owner's OK covers what the autopilot had held back, but never a picture that was used before; 'now' does not wait for the planned times", async () => {
  const w = world(); transact((s) => { const x = made(s, 1, [{ role: "Compliance", id: "prices", note: "A price appears" }, { id: "ig-feed:contrast", note: "hard to read" }]); x.versions[0].renders.find((r) => r.platform === "linkedin")!.plan.repeat = "seen before"; applyAutopilot(s, D); x.held!.linkedin = "seen before"; }); assert.ok(dayFor(load(), D)!.held!["ig-feed"]);
  transact((s) => decideDay(s, `CD-${D}`, "approved")); assert.deepEqual(dayFor(load(), D)!.held, { linkedin: "seen before" }); await w.run("20:00", "21:00"); assert.equal(w.count("ig-feed"), 1); assert.equal(w.count("linkedin"), 0);
  const w2 = world(); transact((s) => { const x = made(s, 1); applyAutopilot(s, D); x.rush = true; }); await w2.run("08:00", "08:50"); assert.equal(w2.sent.length, contentSettings(load()).platforms.filter(canAuto).length, "all before nine, although the plan says afternoon");
});

test("made again with another opening picture: the OK he gave counts on, unless a required check fails now", () => {
  const go = (bad: Parameters<typeof board>[0][]) => { world({ autopilot: false }); return transact((s) => { const d = made(s, 1, bad); d.yes = true; earlierYes(s, d, d.versions[0]); return structuredClone(d); }); };
  const ok = go([]); assert.deepEqual([ok.status, ok.yes, ok.auto], ["approved", undefined, undefined]); assert.equal(load().proposals[0].status, "approved"); const no = go([{ role: "Compliance", id: "prices", note: "A price appears" }]); assert.equal(no.status, "awaiting-owner"); assert.match(no.log.at(-1)!.text, /Needs your OK once more: A price appears/);
});

test("an open Mac stays awake while posts wait, ten minutes at a time; never on another computer or when it is switched off", () => {
  const was = { ...mac }, calls: string[][] = []; mac.run = (a) => { calls.push(a); }; const t = Date.now() + 3600000;
  try { mac.platform = "linux"; assert.equal(stayAwake(true, t), false); mac.platform = "darwin"; assert.equal(stayAwake(false, t), false); assert.equal(stayAwake(true, t), true); assert.equal(stayAwake(true, t + 60000), false, "still awake"); assert.equal(stayAwake(true, t + 10 * 60000), true); process.env.KCMAS_AWAKE = "off"; assert.equal(stayAwake(true, t + 3600000), false); assert.deepEqual(calls, [["-i", "-t", "600"], ["-i", "-t", "600"]]); } finally { Object.assign(mac, was); delete process.env.KCMAS_AWAKE; }
});

test("without the autopilot nothing goes out before the owner's OK", async () => {
  const w = world({ autopilot: false }); transact((s) => { made(s, 1); applyAutopilot(s, D); }); await w.tick("23:00"); assert.equal(w.sent.length, 0); assert.equal(dayFor(load(), D)!.status, "awaiting-owner");
  transact((s) => decideDay(s, `CD-${D}`, "approved")); await w.run("23:01", "23:46"); assert.equal(w.count("ig-reel"), 1); assert.equal(outcome(dayFor(load(), D)!), 1);
});

test("held back: only the post with the problem waits, the owner can let it go; a problem in everything asks the owner", async () => {
  const w = world(); transact((s) => { made(s, 1, [{ id: "ig-feed:contrast", note: "hard to read" }, { role: "Linguist", id: "nl:hard", note: "Dutch" }]); applyAutopilot(s, D); });
  await w.run("17:45", "18:20"); assert.equal(w.count("ig-feed"), 0); assert.equal(w.count("fb-feed"), 1); let d = dayFor(load(), D)!; assert.deepEqual(d.held, { "ig-feed": "hard to read" }, "a caption in a language that is not posted holds nothing");
  transact((s) => release(s, d.id, "ig-feed")); await w.tick("18:40"); assert.equal(w.count("ig-feed"), 1); d = dayFor(load(), D)!; assert.equal(d.held, undefined); assert.throws(() => transact((s) => release(s, d.id, "ig-feed")), /not held/);
  const w2 = world(); transact((s) => { made(s, 1, [{ role: "Compliance", id: "prices", note: "A price appears" }]); applyAutopilot(s, D); }); await w2.tick("23:00"); assert.equal(w2.sent.length, 0); assert.equal(dayFor(load(), D)!.status, "awaiting-owner");
  const v = { renders: [render("ig-reel"), render("ig-feed"), { ...render("linkedin"), error: "boom" }], reviews: board({ role: "Visual check", id: "final:photo", platforms: ["ig-feed"], note: "photo contradicts the words" }, { role: "Visual check", id: "final:text", platforms: [], note: "a matter of taste" }) };
  assert.deepEqual(Object.keys(holds(v, ["en"]).held).sort(), ["ig-feed", "linkedin"]); assert.equal(holds(v, ["en"]).all, undefined);
  assert.deepEqual(Object.keys(holds({ ...v, reviews: board({ role: "Brand", id: "p1:logo" }) }, ["en"]).held).length, 3, "a photo with a foreign logo holds every post that shows it"); assert.ok(holds({ ...v, reviews: board({ role: "Brand", id: "logo" }) }, ["en"]).all);
  assert.deepEqual(Object.keys(holds({ ...v, reviews: board({ id: "ig-feed:nl:caption" }) }).held), ["linkedin"]); assert.deepEqual(Object.keys(holds({ ...v, reviews: board({ id: "ig-feed:post:caption" }) }).held).sort(), ["ig-feed", "linkedin"]); assert.ok(holds({ ...v, reviews: board({ role: "Linguist", id: "ar:hard", note: "Arabic says something else" }) }).held["ig-feed"], "Arabic goes out too, so a mistake in it holds the post");
});

test("an upload that fails: tried again only while nothing can have been published, never twice after a stop, by hand in the end", async () => {
  const w = world({ fail: (p, n) => (p === "ig-reel" && n < 3 ? new PostError("no network", true) : p === "fb-feed" ? new PostError("Meta said no") : p === "linkedin" ? new PostError("no network", true) : null) }); transact((s) => { const x = made(s, 1); x.platforms = x.platforms.filter((y) => ["ig-reel", "fb-feed", "linkedin", "tiktok"].includes(y.platform)); applyAutopilot(s, D); });
  await w.tick("17:45"); let d = dayFor(load(), D)!; assert.equal(d.published!["ig-reel"]!.retry, true); assert.equal(d.published!["fb-feed"]!.retry, undefined); assert.ok(fs.existsSync(path.join(process.env.MEDIA_DIR!, "packages", D, "fb-feed")), "handed over");
  await w.tick("17:50"); assert.equal(dayFor(load(), D)!.published!["ig-reel"]!.tries, 1, "not at once"); await w.tick("17:56"); assert.equal(w.count("ig-reel"), 0); await w.tick("18:10"); assert.equal(w.count("ig-reel"), 0, "the second wait is longer"); await w.tick("18:20"); assert.equal(w.count("ig-reel"), 1); d = dayFor(load(), D)!; assert.equal(d.published!["ig-reel"]!.error, undefined); assert.equal(d.published!.linkedin!.retry, undefined, "three times, then by hand"); assert.ok(fs.existsSync(path.join(process.env.MEDIA_DIR!, "packages", D, "linkedin")));
  transact((s) => { dayFor(s, D)!.published!["ig-story-video"] = { t: new Date().toISOString(), sending: true }; }); const before = w.sent.length; await w.tick("19:30"); d = dayFor(load(), D)!; assert.match(d.published!["ig-story-video"]!.error!, /Look there whether it arrived/); assert.equal(d.published!["ig-story-video"]!.retry, undefined); assert.equal(w.sent.length, before);
});

test("the owner lets KCMAS try again: only what is surely not out, at once, 15 minutes apart on one account; a file Meta did not get is tried again by itself", async () => {
  let ok = false; const no = (p: PlatformId) => (!ok && ["ig-feed", "ig-reel", "fb-feed"].includes(p) ? new PostError("Only photo or video can be accepted as media type.") : null), w = world({ fail: no }), P = () => dayFor(load(), D)!; transact((s) => { const x = made(s, 1); x.platforms = x.platforms.filter((y) => ["ig-reel", "ig-feed", "fb-feed", "yt-short", "tiktok"].includes(y.platform)); applyAutopilot(s, D); });
  await w.run("16:00", "19:30"); assert.deepEqual(againOf(P()).sort(), ["fb-feed", "ig-feed", "ig-reel"]); assert.deepEqual(handList(load(), at("19:30")).filter((x) => x.again).map((x) => x.platform).sort(), ["fb-feed", "ig-feed", "ig-reel"]); assert.equal(w.count("yt-short"), 1); const n = w.sent.length;
  transact((s) => { const x = dayFor(s, D)!; x.published!["ig-reel"]!.error = "KCMAS was stopped while sending it. Look there whether it arrived before you post it by hand."; }); assert.deepEqual(againOf(P()).sort(), ["fb-feed", "ig-feed"], "perhaps it is there: never offered"); assert.throws(() => transact((s) => sendAgain(s, P().id, "ig-reel")), /nothing here/); transact((s) => markPosted(s, P().id, "fb-feed", true)); assert.deepEqual(againOf(P()), ["ig-feed"], "posted by hand"); transact((s) => markPosted(s, P().id, "fb-feed", false));
  ok = true; assert.equal(transact((s) => sendAgain(s, P().id)), 2); assert.equal(againOf(P()).length, 0, "pressed twice changes nothing"); assert.equal(handList(load(), at("19:31")).some((x) => x.platform === "ig-feed"), false, "no longer the owner's"); await w.tick("19:32"); await w.tick("19:33"); assert.equal(w.sent.length, n + 2); assert.equal(P().published!["ig-feed"]!.error, undefined); assert.equal(w.count("ig-feed"), 1); await w.run("19:35", "21:00"); assert.equal(w.sent.length, n + 2, "once");
  assert.deepEqual(againOf({ ...P(), date: "2027-03-01", published: { "ig-feed": { t: "", error: "x" } } }), [], "old posts stay as they are");
  // the real sender: Meta gets no file on any way
  const f0 = globalThis.fetch, env = { ...process.env }; Object.assign(process.env, { META_TOKEN: "T-again", META_PAGE_ID: "PG", PUBLIC_BASE_URL: "https://ops.example.com" });
  try { globalThis.fetch = (async (u: string) => { const h = new URL(u).host; return h === "ops.example.com" ? new Response("x", { status: 530, headers: { "content-type": "text/html" } }) : /\/PG\?/.test(u) ? Response.json({ access_token: "PT", instagram_business_account: { id: "IG" } }) : Response.json({ error: { message: "Only photo or video can be accepted as media type.", code: 9004 } }, { status: 400 }); }) as never;
    await assert.rejects(sendOut({ platform: "ig-feed", file: "renders/x/ig-feed.mp4", caption: "x" }), (e: PostError) => e.retry && /^Instagram did not get the file/.test(e.message) && /ops\.example\.com answered 530 .*the tunnel to this Mac was not connected/.test(e.message));
  } finally { globalThis.fetch = f0; for (const k of ["META_TOKEN", "META_PAGE_ID", "PUBLIC_BASE_URL"]) if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k]; }
});

test("a Wi-Fi that blocks Facebook: KCMAS keeps trying, today and the day after, without giving up; others go on, and on the third day it is the owner's", async () => {
  let blocked = true; const w = world({ fail: (p) => (blocked && ["ig-reel", "ig-feed"].includes(p) ? new PostError("This internet connection does not reach Facebook and Instagram now (ETIMEDOUT).", true, 10, undefined, true) : null) }), P = () => dayFor(load(), D)!; const only = () => transact((s) => { const x = made(s, 1); x.platforms = x.platforms.filter((y) => ["ig-reel", "ig-feed", "yt-short"].includes(y.platform)); applyAutopilot(s, D); });
  only(); await w.run("16:00", "19:00"); for (const p of ["ig-reel", "ig-feed"] as const) { const o = P().published![p]!; assert.deepEqual([o.retry, o.offline], [true, true], `${p}: three hours later still trying`); } assert.equal(w.count("yt-short"), 1); assert.equal(handList(load(), at("19:00")).filter((x) => x.platform.startsWith("ig-")).length, 0); assert.ok(P().log.filter((l) => /no connection/.test(l.text)).length <= 2, "said once, not every ten minutes");
  blocked = false; await w.run("19:05", "20:00"); assert.deepEqual([w.count("ig-reel"), w.count("ig-feed")], [1, 1]); const t = (p: PlatformId) => mins(w.sent.find((x) => x.p === p)!.t); assert.ok(Math.abs(t("ig-reel") - t("ig-feed")) >= 15); assert.equal(P().published!["ig-reel"]!.error, undefined);
  blocked = true; const w2 = world({ fail: (p) => (p.startsWith("ig-") ? new PostError("no way", true, 10, undefined, true) : null) }); only(); await w2.run("16:00", "23:55", 10); await w2.run("00:05", "00:05"); await w2.tick("07:00", "2027-03-11"); assert.equal(P().published!["ig-reel"]!.retry, true, "the next morning it still tries"); await w2.tick("07:00", "2027-03-12"); const o = P().published!["ig-reel"]!; assert.equal(o.retry, undefined); assert.equal(w2.count("ig-reel"), 0);
});

test("after a yes KCMAS looks whether the post is really there; when it is not, the owner sees it and may send it again", async () => {
  const w = world(), P = () => dayFor(load(), D)!, asked: string[] = []; let say: "yes" | "no" | "wait" | "unknown" = "no"; outlet.check = async (p) => { asked.push(p.id); return p.platform === "ig-story-video" ? say : "yes"; }; transact((s) => { const x = made(s, 1); x.platforms = x.platforms.filter((y) => ["ig-story-video", "ig-feed", "yt-short"].includes(y.platform)); applyAutopilot(s, D); });
  await w.tick("11:00"); const story = () => P().published!["ig-story-video"]!; assert.equal(story().error, undefined); await w.tick("11:04"); assert.equal(asked.length, 0); await w.tick("11:05"); assert.equal(asked.length, 1); assert.equal(story().error, undefined, "asked twice before it counts"); await w.tick("11:06"); assert.equal(asked.length, 1); await w.tick("11:12"); assert.match(story().error!, /Instagram said it was posted, but it is not on the account/); assert.deepEqual(againOf(P()), ["ig-story-video"]);
  transact((s) => sendAgain(s, P().id, "ig-story-video")); assert.equal(story().queued, true); await w.tick("11:20"); assert.equal(w.count("ig-story-video"), 2 - 0); say = "yes"; await w.tick("11:26"); assert.equal(story().seen, "yes"); const n = asked.length; await w.run("11:30", "13:00"); assert.equal(asked.length, n, "seen once is enough"); await w.run("16:00", "17:30"); assert.equal(P().published!["ig-feed"]!.seen, "yes"); assert.equal(P().published!["yt-short"]!.seen, undefined);
  // the same number written under two posts: the later one was mistaken for the earlier
  transact((s) => { const x = P().published!["ig-feed"]!, d = dayFor(s, D)!; d.published!["ig-story-video"] = { t: at("17:40").toISOString(), id: x.id, url: "u" }; }); await w.tick("17:46"); assert.match(story().error!, /not on the account/); outlet.check = async () => "unknown";
});

test("a finished post whose picture was used before is made again once; what is out stays, and nothing of it goes out meanwhile", async () => {
  const w = world(), P = () => dayFor(load(), D)!; transact((s) => { const old = made(s, 1, [], "2027-03-05"); old.status = "done"; old.versions[0].renders.forEach((r) => { r.plan.slots[0].assetId = "p1"; }); old.published = { "ig-reel": { t: "2027-03-05T09:00:00Z", id: "old" } }; const x = made(s, 1); x.platforms = x.platforms.filter((y) => ["ig-story-video", "ig-reel", "yt-short"].includes(y.platform)); x.status = "approved"; x.auto = true; s.proposals.find((p) => p.id === x.proposalId)!.status = "approved"; x.published = { "ig-story-video": { t: at("11:00").toISOString(), id: "S", seen: "yes" } }; x.packaged = { "ig-story-video": "x" }; });
  await w.tick("16:00"); const d = P(); assert.ok(["changes", "editing", "failed"].includes(d.status)); assert.equal(d.recuts, 1); assert.equal(w.count("ig-reel"), 0); assert.match(d.log.map((l) => l.text).join("|"), /Made again with another opening picture.*Instagram reel/); assert.equal(d.published!["ig-story-video"]!.id, "S");
  for (let i = 0; i < 100 && ["changes", "editing"].includes(P().status); i++) await new Promise((r) => setTimeout(r, 50));
});

test("Instagram answers with an error: KCMAS looks whether the post is there before it sends anything again", async () => {
  const limit = 'Instagram stopped it for now: too many posts or requests in a short time ("Application request limit reached")', only = (s: Store, ...ps: PlatformId[]) => { const x = made(s, 1); x.platforms = x.platforms.filter((y) => ps.includes(y.platform)); applyAutopilot(s, D); }, out = () => dayFor(load(), D)!.published!["ig-feed"]!;
  const fail = (p: PlatformId, n: number) => (p === "ig-feed" && n === 1 ? new PostError(limit, true, 30, "C1") : null), asked: { container?: string; since: number }[] = [], says = (...a: Awaited<ReturnType<typeof outlet.look>>[]) => { asked.length = 0; outlet.look = async (q) => { asked.push(q); return a[Math.min(asked.length, a.length) - 1]; }; };
  let w = world({ fail }); says({ id: "M1", url: "https://instagram.example/p/1" }); transact((s) => only(s, "ig-feed")); await w.tick("16:00"); assert.deepEqual([out().retry, out().look], [true, "C1"]); assert.equal(handList(load(), at("16:01")).length, 0, "not given to the owner while nobody knows: he would post it twice"); await w.tick("16:10"); assert.equal(asked.length, 0); await w.tick("16:15"); assert.equal(asked[0].container, "C1"); assert.deepEqual([out().url, out().error, w.count("ig-feed")], ["https://instagram.example/p/1", undefined, 0], "it was there: nothing is sent again"); await w.run("16:20", "18:00"); assert.equal(w.count("ig-feed"), 0);
  w = world({ fail }); says("not"); transact((s) => only(s, "ig-feed")); await w.run("16:00", "16:40"); assert.equal(asked.length, 1); assert.equal(w.count("ig-feed"), 1, "it was not there: sent again, once"); assert.equal(out().error, undefined);
  w = world({ fail }); says("unknown"); transact((s) => only(s, "ig-feed")); await w.run("16:00", "17:30"); assert.equal(asked.length, 3); assert.equal(w.count("ig-feed"), 0); assert.match(out().error!, /look there before you post it by hand/); assert.equal(handList(load(), at("17:30")).length, 1);
  // a post that failed with the version before this one
  w = world(); says({ id: "M9", url: "https://instagram.example/p/9" }); transact((s) => { only(s, "ig-feed"); const x = dayFor(s, D)!; x.status = "done"; x.packaged["ig-feed"] = "x"; x.published = { "ig-feed": { t: at("16:00").toISOString(), error: "Application request limit reached", tries: 1 } }; }); assert.equal(handList(load(), at("18:00")).length, 1); await w.tick("18:00"); assert.equal(asked[0].container, undefined); assert.equal(out().url, "https://instagram.example/p/9"); assert.equal(handList(load(), at("18:01")).length, 0);
  w = world(); says("not"); transact((s) => { only(s, "ig-feed"); const x = dayFor(s, D)!; x.status = "done"; x.packaged["ig-feed"] = "x"; x.published = { "ig-feed": { t: at("16:00").toISOString(), error: "Application request limit reached", tries: 1 } }; }); await w.tick("08:00", "2027-03-11"); await w.tick("08:30", "2027-03-11"); assert.equal(asked.length, 1, "looked for once"); assert.equal(w.count("ig-feed"), 1, "it is surely not there: sent again, also the next morning"); outlet.look = async () => "unknown";
});

test("one more post today: its own idea and free times, at most five, not too late, never without photos", () => {
  world(); transact((s) => { made(s, 1); made(s, 2); }); const go = (t: string, o = {}) => transact((s) => extraPost(s, o, at(t))), m = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3), d = go("10:07"), other = daysOn(load(), D).slice(0, 2);
  assert.deepEqual([d.id, d.slot, d.extra, d.status], [`CD-${D}-3`, 3, true, "brief"]); assert.ok(other.every((x) => `${x.line} ${x.angle}` !== `${d.line} ${d.angle}`)); assert.equal(d.platforms.length, other[0].platforms.length); assert.ok(d.platforms.every((p) => m(p.time) >= m("10:37") && other.every((x) => Math.abs(m(x.platforms.find((y) => y.platform === p.platform)!.time) - m(p.time)) >= 90)));
  assert.equal(d.platforms.find((p) => p.platform === "ig-reel")!.time, "10:45", "soon, not after everything else"); const late = go("20:20"); assert.equal(late.slot, 4); assert.ok(late.platforms.length > 0 && late.platforms.every((p) => m(p.time) <= m("23:45")));
  assert.throws(() => go("23:40"), /too late/); assert.throws(() => go("10:00", { line: "tamarind" }), /no photos or clips for this product/); go("06:00"); assert.throws(() => go("06:00"), /5 posts a day/);
  const again = transact((s) => ensureBrief(s, D, { slot: 3, force: true })); assert.equal(again.extra, true, "another idea keeps it an extra post");
});

test("whose post it is: given to the owner before the connection it stays his, and he can tick it on the page", async () => {
  world(); transact((s) => { const x = made(s, 1); x.status = "approved"; x.packaged["ig-feed"] = "x"; }); const d = () => dayFor(load(), D)!; assert.ok(forOwner(d(), "ig-feed", "auto"), "it was ready before Instagram was connected, so KCMAS does not send it"); assert.ok(!forOwner(d(), "ig-reel", "auto")); assert.ok(forOwner(d(), "tiktok", "hand")); assert.ok(handList(load(), at("10:00")).some((x) => x.platform === "ig-feed"));
  const { POST } = await import("@/app/api/content/day/route"), ask = async (b: unknown) => (await POST(new Request("http://x/", { method: "POST", body: JSON.stringify({ date: D, slot: 1, ...(b as object) }) }))).status; assert.equal(await ask({ action: "posted", platform: "tiktok", on: true }), 200); assert.ok(d().handed!.tiktok); assert.equal(await ask({ action: "posted", platform: "tiktok", on: false }), 200); assert.equal(d().handed!.tiktok, undefined);
});

test("the last look says what must not go out unseen; a matter of taste holds nothing, a missing answer counts as a stop", async () => {
  const ep = { baseUrl: "http://x", model: "m" } as never, rs = [render("ig-reel"), render("fb-reel"), render("ig-feed", "a.jpg"), render("linkedin", "b.jpg")], say = (issues: unknown[]) => ({ ep, grab: async () => Buffer.from("x"), fetch: (async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ issues }) } }], content: [{ type: "text", text: JSON.stringify({ issues }) }] }), { status: 200, headers: { "content-type": "application/json" } })) as never });
  const a = await lookAtFinal(rs, say([{ frame: 2, problem: "photo does not fit", fix: "photo", stop: true }, { frame: 3, problem: "a bit dark", stop: false }])); assert.ok("swap" in a, JSON.stringify(a)); assert.deepEqual((a as { swap: { id: string; platforms: string[] }[] }).swap.map((x) => [x.id, x.platforms]), [["p1", ["ig-feed"]]], "a picture that does not show its words is swapped and waits"); assert.equal("stop" in a, false);
  const h = holds({ renders: rs, reviews: [visualReview(rs, "A", [], null, a as never)] }); assert.deepEqual(Object.keys(h.held), ["ig-feed"]);
  const b = await lookAtFinal(rs, say([{ frame: 1, problem: "words cut off" }])); assert.deepEqual((b as { stop: string[] }).stop, ["ig-reel", "fb-reel"], "every video is cut from the same shots");
});

test("for you to post: what KCMAS cannot upload is ready with its captions at once, ticked off by hand, and what is left from yesterday stays", async () => {
  const w = world({ fail: (p) => (p === "fb-feed" ? new PostError("Meta said no") : null) }); outlet.connections = () => ({ meta: true, youtube: false, linkedin: false }); transact((s) => { made(s, 1); made(s, 2, [{ id: "tiktok:contrast", note: "hard to read" }]); }); assert.equal(handList(load(), at("10:00")).length, 0, "not before it is approved"); transact((s) => applyAutopilot(s, D));
  let l = handList(load(), at("10:00")); const by = (n: number) => l.filter((x) => x.slot === n).map((x) => x.platform).sort(); assert.deepEqual(by(1), ["linkedin", "tiktok", "wa-status", "yt-short"]); assert.deepEqual(by(2), ["linkedin", "wa-status", "yt-short"], "a post that is held back is not handed over"); assert.ok(l.every((x) => !x.due)); assert.deepEqual(l.map((x) => x.time), [...l.map((x) => x.time)].sort());
  await w.run("11:00", "16:45"); l = handList(load(), at("16:45")); assert.deepEqual(l.filter((x) => x.due).map((x) => x.platform), ["wa-status", "linkedin", "fb-feed"], "their time has come, and the upload that was refused is here too"); assert.match(l.find((x) => x.platform === "fb-feed")!.why!, /Meta said no/); assert.equal(handDue(dayFor(load(), D)!), 3); assert.equal(w.count("linkedin"), 0);
  const z = handZip(load(), l).toString("latin1"); for (const n of [`${D} 14.00 LinkedIn post/KrakaCoal_linkedin_${D}_1.mp4`, `${D} 14.00 LinkedIn post/caption All languages.txt`, `${D} 19.00 LinkedIn post/KrakaCoal_linkedin_${D}_2.mp4`]) assert.ok(z.includes(n), n);
  transact((s) => markPosted(s, `CD-${D}`, "linkedin", true)); l = handList(load(), at("16:45")); assert.ok(l.at(-1)!.done && l.at(-1)!.platform === "linkedin", "done goes to the end"); assert.equal(handDue(dayFor(load(), D)!), 2); transact((s) => markPosted(s, `CD-${D}`, "linkedin", false)); assert.equal(handDue(dayFor(load(), D)!), 3); transact((s) => markPosted(s, `CD-${D}`, "linkedin", true)); assert.throws(() => transact((s) => markPosted(s, `CD-${D}`, "x-post", true)), /not ready/);
  l = handList(load(), at("08:00", "2027-03-11")); assert.ok(l.length > 0 && l.every((x) => x.due && !x.done) && !l.some((x) => x.platform === "linkedin" && x.slot === 1)); assert.equal(handList(load(), at("08:00", "2027-03-12")).length, 0);
});

test("tidy: drafts go after 3 days, copies after 30, finished files after 90; the library and unknown folders are never touched", async () => {
  const { tidy } = await import("./tidy"), M = process.env.MEDIA_DIR!, put = (f: string) => { fs.mkdirSync(path.dirname(path.join(M, f)), { recursive: true }); fs.writeFileSync(path.join(M, f), "1234"); return f; }, has = (f: string) => fs.existsSync(path.join(M, f)), s = seedStore();
  const day = (date: string, status: string) => { const d = makeBrief(s, date, "x"); d.status = status as never; d.versions = [{ id: "F", variant: "A", round: 1, reviews: [], score: 1, createdAt: "", renders: [{ ...render("ig-reel", put(`renders/CD-${date}/r1-A/ig-reel-A.mp4`)), thumb: put(`renders/CD-${date}/r1-A/ig-reel-A.jpg`) }] }]; d.chosen = "F"; put(`renders/CD-${date}/r1-B/ig-reel-B.mp4`); put(`packages/${date}/ig-reel/a.mp4`); return d; };
  s.contentDays = [day("2027-03-09", "done"), day("2027-03-01", "done"), day("2027-02-28", "awaiting-owner"), day("2027-01-20", "done"), day("2026-11-01", "done")]; for (const f of ["assets/mine.jpg", "renders/quick/x/a.jpg", "renders/other.txt"]) put(f);
  assert.ok(tidy(s, D) > 0); assert.ok(has("renders/CD-2027-03-09/r1-B/ig-reel-B.mp4"), "yesterday stays whole"); assert.ok(!has("renders/CD-2027-03-01/r1-B") && has("renders/CD-2027-03-01/r1-A/ig-reel-A.mp4") && has("renders/CD-2027-03-01/r1-A/ig-reel-A.jpg") && has("packages/2027-03-01/ig-reel/a.mp4")); assert.ok(has("renders/CD-2027-02-28/r1-B/ig-reel-B.mp4"), "still waiting for the owner");
  assert.ok(has("renders/CD-2027-01-20/r1-A/ig-reel-A.mp4") && !has("packages/2027-01-20")); assert.ok(!has("renders/CD-2026-11-01")); for (const f of ["assets/mine.jpg", "renders/quick/x/a.jpg", "renders/other.txt"]) assert.ok(has(f), f); assert.equal(tidy(s, D), 0, "nothing left to do");
});

// ---------------------------------------------------------------- the networks, played by a pretend server
type Call = { url: string; method: string; headers: Record<string, string>; body: string };
function pretend(answer: (c: Call) => { status?: number; json?: unknown; headers?: Record<string, string> } | Error): { http: Http; calls: Call[] } {
  const calls: Call[] = []; return { calls, http: async (url, init) => { const c = { url, method: init.method, headers: init.headers ?? {}, body: typeof init.body === "string" ? init.body : `<${init.body?.length ?? 0} bytes>` }; calls.push(c); const r = answer(c); if (r instanceof Error) throw r; return { status: r.status ?? 200, headers: { get: (n) => r.headers?.[n.toLowerCase()] ?? null }, text: async () => JSON.stringify(r.json ?? {}) }; } };
}
const FILE = path.join(TEST_DIR, "clip.mp4"); fs.writeFileSync(FILE, "12345");
const Y = { clientId: "c", clientSecret: "SECRET-C", refreshToken: "SECRET-R", since: "" };

test("YouTube: a public video with title and text; a lost connection before the upload may be tried again, after it never", async () => {
  const good = (c: Call) => (c.url.includes("oauth2") ? { json: { access_token: "T" } } : c.method === "POST" ? { headers: { location: "https://up.example/1" } } : { json: { id: "abc", status: { privacyStatus: "public" } } });
  const a = pretend(good), r = await postYouTube(FILE, { title: "How long\ndoes it <burn>?", description: "More\nkrakacoal.com" }, a.http, Y); assert.equal(r.url, "https://www.youtube.com/watch?v=abc"); const meta = JSON.parse(a.calls[1].body); assert.deepEqual([meta.snippet.title, meta.status.privacyStatus, meta.status.selfDeclaredMadeForKids], ["How long does it burn?", "public", false]); assert.equal(a.calls[2].body, "<5 bytes>"); assert.equal(a.calls[1].headers.authorization, "Bearer T");
  const fails = async (f: (c: Call) => ReturnType<Parameters<typeof pretend>[0]>) => { try { await postYouTube(FILE, { title: "t", description: "d" }, pretend(f).http, Y); } catch (e) { return e as PostError; } throw new Error("should fail"); };
  assert.equal((await fails((c) => (c.url.includes("up.example") ? new Error("reset") : good(c)))).retry, false); assert.equal((await fails((c) => (c.url.includes("oauth2") ? new Error("offline") : good(c)))).retry, true); assert.equal((await fails((c) => (c.url.includes("uploadType") ? { status: 503, json: {} } : good(c)))).retry, true); assert.equal((await fails((c) => (c.url.includes("uploadType") ? { status: 403, json: { error: { message: "quota" } } } : good(c)))).retry, false);
  const ended = await fails((c) => (c.url.includes("oauth2") ? { status: 400, json: { error: "invalid_grant", error_description: "Token has been expired or revoked." } } : good(c))); assert.match(ended.message, /youtube:setup/); assert.doesNotMatch(ended.message, /SECRET/);
  assert.match((await fails((c) => (c.url.includes("up.example") ? { json: { id: "abc", status: { privacyStatus: "private" } } } : good(c)))).message, /keeps the video private/);
});

test("LinkedIn: the profile and the page each in their own way, hashtags stay hashtags, the permission renews or says when it ends", async () => {
  const L = { clientId: "c", clientSecret: "SECRET-C", accessToken: "T1", endsAt: new Date(Date.now() + 40 * 86400000).toISOString(), author: "urn:li:person:9", name: "Me" };
  const person = pretend((c) => (c.url.includes("registerUpload") ? { json: { value: { asset: "urn:li:digitalmediaAsset:A", uploadMechanism: { "com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest": { uploadUrl: "https://up.example/2" } } } } } : c.url.includes("ugcPosts") ? { status: 201, headers: { "x-restli-id": "urn:li:share:5" } } : {}));
  assert.equal((await postLinkedIn(FILE, "Hello (world) #charcoal", person.http, L)).url, "https://www.linkedin.com/feed/update/urn:li:share:5"); const post = JSON.parse(person.calls[2].body); assert.equal(post.specificContent["com.linkedin.ugc.ShareContent"].shareCommentary.text, "Hello (world) #charcoal"); assert.equal(post.visibility["com.linkedin.ugc.MemberNetworkVisibility"], "PUBLIC"); assert.equal(person.calls[1].method, "PUT");
  const page = pretend((c) => (c.url.includes("initializeUpload") ? { json: { value: { uploadUrl: "https://up.example/3", image: "urn:li:image:B" } } } : c.url.endsWith("/rest/posts") ? { status: 201, headers: { "x-restli-id": "urn:li:share:6" } } : {})); await postLinkedIn(FILE, "2–3 h (burn) #shisha_coal", page.http, { ...L, author: "urn:li:organization:77" }); const p = JSON.parse(page.calls[2].body); assert.equal(p.author, "urn:li:organization:77"); assert.equal(p.commentary, "2–3 h \\(burn\\) #shisha\\_coal"); assert.match(page.calls[2].headers["linkedin-version"], /^\d{6}$/); assert.equal(littleText("a|b # c #d"), "a\\|b \\# c #d");
  const lost = pretend((c) => (c.url.includes("ugcPosts") ? new Error("reset") : c.url.includes("registerUpload") ? { json: { value: { asset: "A", uploadMechanism: { "com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest": { uploadUrl: "https://up.example/2" } } } } } : {})); await assert.rejects(postLinkedIn(FILE, "x", lost.http, L), (e: PostError) => e.retry === false);
  saveSocial({ linkedin: { ...L, endsAt: new Date(Date.now() + 86400000).toISOString(), refreshToken: "SECRET-R" } }); assert.equal(fs.statSync(SOCIAL_FILE()).mode & 0o777, 0o600); const again = pretend((c) => (c.url.includes("oauth/v2/accessToken") ? { json: { access_token: "T2", expires_in: 5184000 } } : c.url.includes("registerUpload") ? { status: 401, json: { message: "no" } } : {})); await assert.rejects(postLinkedIn(FILE, "x", again.http)); assert.equal(readSocial().linkedin!.accessToken, "T2"); assert.equal(linkedinDaysLeft(), null);
  saveSocial({ linkedin: { ...L, endsAt: new Date(Date.now() - 1000).toISOString() } }); assert.equal(connections({}).linkedin, false); assert.ok(linkedinDaysLeft()! < 0); await assert.rejects(postLinkedIn(FILE, "x", again.http), /linkedin:setup/); fs.unlinkSync(SOCIAL_FILE());
});

test("a Facebook reel: fetched from our link, published once; a refusal is final, a hiccup before publishing is not", async () => {
  const { clearMetaCache } = await import("../meta/graph"), real = globalThis.fetch, seen: string[] = []; Object.assign(process.env, { META_TOKEN: "x".repeat(60), META_PAGE_ID: "7", PUBLIC_BASE_URL: "https://ops.example" }); let mode = "ok";
  globalThis.fetch = (async (u: string, i: RequestInit) => { const url = String(u), b = String(i.body ?? ""), j = (x: unknown, s = 200) => new Response(JSON.stringify(x), { status: s }); seen.push(`${url.replace(/\?.*/, "")} ${b.match(/upload_phase=\w+/)?.[0] ?? ""}`); if (url.includes("/7?")) return j({ access_token: "PT" }); if (b.includes("upload_phase=start")) return mode === "down" ? j({ error: { message: "try later", code: 2 } }, 500) : j({ video_id: "V", upload_url: "https://rupload.example/V" }); if (url.includes("rupload")) { assert.match(String((i.headers as Record<string, string>).file_url), /^https:\/\/ops\.example\/api\/share\?/); return j({ success: true }); } if (mode === "cut") throw new TypeError("fetch failed"); return j({ success: true, post_id: "P" }); }) as never;
  try {
    clearMetaCache(); const go = () => sendOut({ platform: "fb-reel", file: "renders/x/ig-reel.mp4", caption: "Hi" }); assert.deepEqual(await go(), { id: "P", url: "https://www.facebook.com/reel/V" }); assert.ok(seen.some((x) => x.endsWith("/7/video_reels upload_phase=finish")));
    mode = "down"; await assert.rejects(go(), (e: PostError) => e.retry === true); mode = "cut"; await assert.rejects(go(), (e: PostError) => e.look === "V", "it may have been published: KCMAS looks for it before anything is sent again");
  } finally { globalThis.fetch = real; for (const k of ["META_TOKEN", "META_PAGE_ID", "PUBLIC_BASE_URL"]) delete process.env[k]; clearMetaCache(); }
  for (const [a, b] of Object.entries(TWIN) as [PlatformId, PlatformId][]) { const x = PLATFORMS.find((p) => p.id === a)!, y = PLATFORMS.find((p) => p.id === b)!; assert.deepEqual([x.w, x.h, x.safeTop, x.safeBottom, x.safeRight, x.secMin, x.secMax], [y.w, y.h, y.safeTop, y.safeBottom, y.safeRight, y.secMin, y.secMax], `${a} can use the file of ${b}`); } assert.equal(NET["wa-status"], undefined);
});

test("setup commands: the secret is never shown, the sign-in comes back to this computer, the key is saved for this user only", { timeout: 60000 }, async () => {
  const http = await import("node:http"), srv = http.createServer((q, r) => { r.setHeader("content-type", "application/json"); const u = q.url ?? ""; r.end(JSON.stringify(u.includes("channels") ? { items: [{ snippet: { title: "KrakaCoal" } }] } : u.includes("userinfo") ? { sub: "me1", name: "Owner" } : { access_token: "AT", refresh_token: u.includes("google") ? "RT" : undefined, expires_in: 5184000, scope: "youtube.upload" })); }); await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok)); const base = `http://127.0.0.1:${(srv.address() as { port: number }).port}`, file = path.join(TEST_DIR, "social-setup.json");
  const run = (script: string, input: string, bad = false) => new Promise<string>((ok) => { const p = spawn(process.execPath, ["--import", "tsx", path.join(process.cwd(), "scripts", script)], { env: { ...process.env, SOCIAL_FILE: file, KCMAS_NO_BROWSER: "1", KCMAS_GOOGLE_TOKEN: `${base}/google/token`, KCMAS_GOOGLE_API: base, KCMAS_LINKEDIN_AUTH: base, KCMAS_LINKEDIN_API: base } }); let out = "", went = false; const on = (d: Buffer) => { out += d; const u = out.match(/https:\/\/(accounts\.google|www\.linkedin)\S+/)?.[0]; if (u && !went) { went = true; const q = new URL(u).searchParams; void fetch(`${q.get("redirect_uri")!.replace("localhost", "127.0.0.1")}?code=abc&state=${bad ? "wrong" : q.get("state")}`); } }; p.stdout.on("data", on); p.stderr.on("data", on); p.on("close", () => ok(out)); p.stdin.end(input); });
  try {
    const [y, l] = await Promise.all([run("youtube-setup.ts", "123-abc.apps.googleusercontent.com\nGOCSPX-very-secret-1\n"), run("linkedin-setup.ts", "77abcdefgh\nWPL-very-secret-2\n\n")]); assert.match(y, /ok {5}YouTube channel: KrakaCoal/); assert.match(l, /ok {5}LinkedIn: Owner/); assert.match(l, /LinkedIn ends this permission on/); assert.doesNotMatch(y + l, /very-secret/);
    const saved = JSON.parse(fs.readFileSync(file, "utf8")); assert.equal(saved.youtube.refreshToken, "RT"); assert.equal(saved.linkedin.author, "urn:li:person:me1"); assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    assert.match(await run("youtube-setup.ts", "\n\n", true), /did not fit[\s\S]*Nothing was changed/); assert.match(await run("linkedin-setup.ts", "no spaces please\nx\n\n"), /does not look like a client ID/);
  } finally { srv.close(); }
});
void localDate;

test("why a post still comes by hand: said per network, without a look at any key", async () => {
  const { autoHelp, envFile } = await import("./autohelp"), cfg = { platforms: ["ig-reel", "fb-reel", "yt-short", "linkedin", "tiktok"] as PlatformId[], autoPost: [] as PlatformId[] }, none = { meta: false, youtube: false, linkedin: false }, full = { META_TOKEN: "secret-token", META_PAGE_ID: "1", PUBLIC_BASE_URL: "https://x.example" };
  const st = (l: ReturnType<typeof autoHelp>) => l.map((x) => `${x.net}:${x.state}`); assert.deepEqual(st(autoHelp(cfg, none, {}, {})), ["meta:connect", "youtube:connect"], "LinkedIn is posted by hand by choice, TikTok always");
  assert.deepEqual(st(autoHelp(cfg, none, {}, full)), ["meta:restart", "youtube:connect"], "saved, but KCMAS was not started again"); assert.match(autoHelp(cfg, none, {}, { META_TOKEN: "x" })[0].missing!, /the Facebook Page and the web address/); assert.ok(!JSON.stringify(autoHelp(cfg, none, full, full)).includes("secret-token"));
  const off = autoHelp(cfg, ALL, full, full); assert.deepEqual(st(off), ["meta:off", "youtube:off", "linkedin:off"]); assert.deepEqual(off[0].places, ["Instagram reel", "Facebook reel"]); assert.deepEqual(autoHelp({ ...cfg, autoPost: ["ig-reel"] }, ALL, full, full)[0].places, ["Facebook reel"]);
  const f = path.join(TEST_DIR, "env.test"); fs.writeFileSync(f, "# META_TOKEN=no\nMETA_TOKEN=\"abc\"\nMETA_PAGE_ID=\nPUBLIC_BASE_URL=https://x.example\n"); assert.deepEqual([envFile(f).META_TOKEN, envFile(f).META_PAGE_ID], ["abc", ""]); assert.deepEqual(envFile(path.join(TEST_DIR, "nothing")), {});
  const { PATCH } = await import("@/app/api/content/settings/route"), ask = (b: unknown) => PATCH(new Request("http://x/", { method: "PATCH", body: JSON.stringify(b) })); world({ autopilot: false }); transact((s) => { s.settings.content!.autoPost = []; });
  await ask({ autoOn: "meta" }); const c = contentSettings(load()); assert.ok(c.autoPost!.length > 3 && c.autoPost!.every((p) => NET[p] === "meta")); assert.ok(!c.autopilot, "the OK for each post stays with the owner"); await ask({ autoOn: "nonsense" }); assert.deepEqual(contentSettings(load()).autoPost, c.autoPost);
  const { whoPosts } = await import("./autohelp"), none2 = autoHelp(cfg, none, {}, {}), say = (p: PlatformId, w: "auto" | "could" | "hand", h = none2, test = false) => whoPosts(p, w, h, test);
  assert.deepEqual(say("ig-reel", "could"), { fix: true, text: "Facebook and Instagram: not connected yet" }); assert.equal(say("ig-reel", "could", autoHelp(cfg, none, {}, full)).text, "Facebook and Instagram: connected, start KCMAS again"); assert.equal(say("fb-reel", "could", off).text, "Facebook and Instagram: connected, not switched on");
  assert.deepEqual([say("tiktok", "hand"), say("linkedin", "could"), say("ig-reel", "auto"), say("ig-reel", "could", off, true)], [{ text: "you post this one" }, { text: "you post this one" }, { text: "posted by KCMAS" }, { text: "test footage, not posted" }]);
});
