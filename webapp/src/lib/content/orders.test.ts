import { TEST_DIR } from "./test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { seedStore } from "../seed";
import { load, propose, save, transact } from "../store";
import { PLATFORMS, type PlatformId } from "../agents/content";
import { canAuto } from "./channels";
import { contentTick, dayFor, localDate, outlet } from "./day";
import { postsWords, saysStop, saysUpload, saysYes, SHALL, stopOrder, uploadOrder, wantsNow, whichPost } from "./orders";
import { contentSettings, defaultContentSettings, makeBrief } from "./plan";
import { PostError } from "./social";
import { commandState, type Around } from "../command/state";
import { byRules, digest, talk } from "../command/chat";
import { studioState } from "./studio";
import type { Check, ContentAsset, ContentDay, Render, Review, Role } from "./types";

const D = localDate(), day = (n: number) => localDate(new Date(Date.now() + n * 86400000)), at = (hm: string, date = D) => new Date(`${date}T${hm}:00`), LIB = ["p1", "p2", "e1", "k1"].map((id, i): ContentAsset => ({ id, kind: "image", file: `assets/${id}`, original: id, bytes: 1, sha256: id, line: "coconut", shot: (["product", "product", "ember", "packing"] as const)[i], note: "", rights: true, uploadedAt: "2026-01-01T00:00:00Z", source: "upload", quality: { flags: [], level: "good" }, w: 1500, h: 2000, used: [] }));
const render = (platform: PlatformId, cover: string): Render => { const p = PLATFORMS.find((x) => x.id === platform)!; return { platform, file: `renders/x/${platform}.mp4`, kind: p.kind, ...(p.kind === "video" ? { sound: "none" as const } : {}), plan: { platform, variant: "A", w: p.w, h: p.h, kind: p.kind, slots: [{ role: "hook", assetId: cover, start: 0, dur: 2, text: ["x"] }], lang: "en", seconds: 2, params: {} as never } }; };
/** A day with finished posts that wait for an OK, and a pretend outside world. */
function world(posts: { slot?: number; date?: string; bad?: (Partial<Check> & { role?: Role })[]; status?: ContentDay["status"] }[], fail?: (p: PlatformId) => Error | null) {
  if (!fs.existsSync(process.env.DATA_FILE!)) save(seedStore()); delete (globalThis as { __covers?: unknown }).__covers; const c = defaultContentSettings(), sent: string[] = [];
  transact((s) => { s.proposals = []; s.contentAssets = LIB; s.today = D; delete s.command; delete s.settings.paused; s.settings.content = { ...c, briefTime: "23:59", editTime: "23:59", autoPost: c.platforms.filter(canAuto) }; s.contentDays = posts.map(({ slot = 1, date = D, bad = [], status = "awaiting-owner" }, i) => {
    const d = makeBrief(s, date, `${date}T00:00:00Z`, { slot }), p = propose(s, { agent: "Content studio agent", level: 2, title: "Post", summary: "", action: { type: "publish_content", data: { dayId: d.id } } });
    const rv: Review[] = bad.map(({ role = "Editor", ...x }) => ({ role, variant: "A", score: 3, pass: false, notes: [], checks: [{ id: "x", ok: false, level: "fail", note: "wrong", ...x }] })); return Object.assign(d, status === "brief" ? {} : { versions: [{ id: "V", variant: "A", round: 1, renders: d.platforms.map((x) => render(x.platform, LIB[i % 4].id)), reviews: rv, score: 5, createdAt: "" }], chosen: "V", status, proposalId: p.id }); }); });
  for (const p of PLATFORMS) { const f = path.join(process.env.MEDIA_DIR!, "renders/x", `${p.id}.mp4`); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, "x"); }
  outlet.connections = () => ({ meta: true, youtube: true, linkedin: true }); outlet.send = async (x) => { const e = fail?.(x.platform); if (e) throw e; sent.push(x.platform); return { id: `${x.platform}-${sent.length}` }; };
  const run = async (from: string, to: string) => { for (let t = at(from).getTime(); t <= at(to).getTime(); t += 300000) { outlet.now = () => t; await contentTick(new Date(t)); await new Promise((r) => setTimeout(r, 2)); } }; outlet.now = () => at("20:00").getTime(); return { sent, run };
}
const AUTO = defaultContentSettings().platforms.filter(canAuto).length, around = (): Around => ({ now: at("20:00"), memory: { freeGb: 4, totalGb: 8 }, jobs: [], edit: null, searching: false, canSearch: true, metaReady: true, plan: { on: false, limits: null, paused: null, calls: 0, cap: 200, model: null } }), state = async () => commandState(load(), around());
const order = (t: string) => transact((s) => uploadOrder(s, t, whichPost(t), at("20:00").getTime()));

test("his own words: a plain order counts, in English and Indonesian; a question, a no, or something else does not", () => {
  for (const t of ["tell the creative director on content studio to upload it", "Upload the posts now", "upload it", "please publish today's posts", "post them all", "approve today's posts", "ok to the posts", "approve all posts for me", "can you upload them?", "Why is it not out? Upload it now.", "unggah sekarang", "posting semua konten", "send them out"]) assert.ok(saysUpload(t), t);
  for (const t of ["did the posts upload?", "when will you upload it?", "why was it not uploaded", "don't upload it yet", "do not post it", "jangan upload dulu", "I will upload it myself", "upload the photos to the library", "approve the quote", "approve all for me", "post the letter to the buyer", "the second post is nice", "what should I do first?", "upload the price list", "stop the posts"]) assert.ok(!saysUpload(t), t);
  for (const t of ["don't post post 2", "stop today's posts", "skip post 1", "jangan posting hari ini", "do not upload it"]) assert.ok(saysStop(t), t); for (const t of ["stop", "stop the order of Al Nour", "pause", "should we skip the posts?", "upload it"]) assert.ok(!saysStop(t), t);
  assert.deepEqual(["upload post 2", "the second post please", "post 2 videos", "upload it", "postingan pertama", "post no. 1"].map(whichPost), [2, 2, undefined, undefined, 1, 1]); assert.deepEqual([wantsNow("upload it now"), wantsNow("upload it"), wantsNow("sekarang ya")], [true, false, true]);
  assert.ok(saysYes("yes please", SHALL)); assert.ok(saysYes("ya", SHALL)); assert.ok(!saysYes("yes", "Two buyers wait for an answer.")); assert.ok(!saysYes("yes, approve the quote", SHALL)); assert.ok(!saysYes("no", SHALL));
});

test("'upload it' late in the evening: both posts have his OK and go out, he hears when, and what he uploads himself", async () => {
  const w = world([{}, { slot: 2 }]), r = order("tell the creative director on content studio to upload it now"); assert.match(r.said, new RegExp(`^Post 1 and Post 2 have your OK now\\. The content team uploads ${AUTO * 2} files\\. The first one goes out within a minute, the last one at about \\d\\d:\\d\\d\\.`)); assert.match(r.said, /You upload yourself: WhatsApp status and TikTok video\. The files and texts are ready/); assert.deepEqual(r.links, ["/content", "/content?tab=post"]);
  const d = dayFor(load(), D)!; assert.equal(d.status, "approved"); assert.ok(d.rush); assert.match(d.log.map((l) => l.text).join("|"), /Your order from the main office: "tell the creative director/); assert.ok(load().audit.some((x) => x.event === "proposal.approved" && x.actor === "owner")); await w.run("20:00", "23:00"); assert.equal(w.sent.length, AUTO * 2);
  assert.match(order("upload it").said, /Post 1 and Post 2 are finished already/);
});

test("only the post he names; a post with a problem waits for his eyes; one that is not made yet asks later", () => {
  world([{}, { slot: 2 }]); assert.match(order("upload post 2").said, /^Post 2 has your OK now/); assert.equal(dayFor(load(), D)!.status, "awaiting-owner"); assert.equal(dayFor(load(), D, 2)!.rush, undefined, "at its planned times");
  world([{ bad: [{ role: "Compliance", id: "prices", note: "A price appears." }] }, { slot: 2, status: "brief" }]); const r = order("upload the posts").said; assert.match(r, /^Not uploaded\. Post 1 is not uploaded: A price appears\. Look at it, and press "OK to post"/); assert.match(r, /Post 2 is still being made and will ask for your OK/); assert.equal(dayFor(load(), D)!.status, "awaiting-owner");
  world([{ bad: [{ id: "ig-feed:contrast", note: "hard to read" }] }]); assert.match(order("upload it").said, /Post 1: Instagram feed post held back \(hard to read\)/); assert.deepEqual(dayFor(load(), D)!.held, { "ig-feed": "hard to read" });
  world([]); assert.match(order("upload it").said, /^Not uploaded: no post has been made today yet/); world([{}]); assert.match(order("upload post 2").said, /no post 2 today/); transact((s) => { s.settings.paused = { at: "", by: "owner" }; }); assert.match(order("upload it").said, /^Not uploaded: the team is paused/); assert.equal(dayFor(load(), D)!.status, "awaiting-owner");
});

test("yesterday's forgotten pack goes along; what had failed is tried again; 'do not post it' keeps the rest back", async () => {
  world([{ date: day(-1) }, {}]); assert.match(order("upload it").said, /^Yesterday's post 1 and Post 1 have your OK now/);
  let ok = false; const w = world([{}], (p) => (!ok && p === "ig-feed" ? new PostError("Meta said no") : null)); order("upload it"); await w.run("20:00", "21:30"); assert.equal(dayFor(load(), D)!.status, "done"); ok = true; outlet.now = () => at("21:30").getTime(); assert.match(transact((s) => uploadOrder(s, "upload it again")).said, /1 upload that did not work is tried again/); const n = w.sent.length; await w.run("21:35", "22:00"); assert.equal(w.sent.length, n + 1);
  world([{}, { slot: 2 }]); assert.match(transact((s) => stopOrder(s, 2)).said, /^Stopped: Post 2\./); assert.deepEqual([dayFor(load(), D)!.status, dayFor(load(), D, 2)!.status], ["awaiting-owner", "skipped"]); transact((s) => stopOrder(s)); assert.match(transact((s) => stopOrder(s)).said, /^Nothing to stop/);
});

test("the main office knows the studio: its team and its posts are in the talk, and the order is done there", async () => {
  delete process.env.AI_PROVIDER; world([{}]); const s = load(), st = await state(), studio = studioState(s, D, { now: at("20:00"), jobs: [], edit: null, canSee: false, canWrite: false }); const d = digest(s, st, studio); assert.match(d, /Content studio, its team:\n(- .*\n)*- Creative director: Post 1 waits for your OK/); assert.match(d, /Content studio, the posts:\n- Post 1 \(.*\): finished, waits for the owner's OK/);
  assert.deepEqual(byRules(s, st, "can you upload them?").start.map((x) => x.work), ["post_content"]); assert.deepEqual(byRules(s, st, "did the posts upload?").start, []);
  const a = await talk("tell the creative director on content studio to upload it", state); assert.match(a.did!.join(), /^Post 1 has your OK now/); assert.ok(a.links!.some((l) => l.href === "/content")); assert.equal(dayFor(load(), D)!.status, "approved"); assert.match(postsWords(load())[0], /has the owner's OK; goes out by itself: /);
  world([{}]); const no = await talk("approve all for me", state); assert.match(no.text, /Only you can approve/); assert.equal(dayFor(load(), D)!.status, "awaiting-owner"); await talk("don't post post 1", state); assert.equal(dayFor(load(), D)!.status, "skipped");
});

test("a model that wants to post without his plain word only gets a question; his yes does it", async () => {
  world([{}]); const app = path.join(TEST_DIR, "orders-app.mjs"), put = (json: unknown) => fs.writeFileSync(app, `#!/usr/bin/env node\nfor await (const _ of process.stdin); console.log(JSON.stringify({ type: "result", is_error: false, result: "{}", structured_output: ${JSON.stringify(json)}, total_cost_usd: 0, modelUsage: {} }));`, { mode: 0o755 });
  put({ answer: "I let them upload it.", start: [{ work: "post_content", detail: "now" }], open: [] }); process.env.AI_PROVIDER = "plan"; process.env.AI_PLAN_COMMAND = app;
  try { const a = await talk("are the posts nice?", state); assert.equal(a.by, "model"); assert.equal(a.text, SHALL); assert.equal(a.did, undefined); assert.equal(dayFor(load(), D)!.status, "awaiting-owner"); const b = await talk("yes", state); assert.match(b.did!.join(), /Post 1 has your OK now/); assert.equal(dayFor(load(), D)!.status, "approved"); } finally { delete process.env.AI_PROVIDER; delete process.env.AI_PLAN_COMMAND; }
});
