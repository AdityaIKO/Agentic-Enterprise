import "./test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import { seedStore } from "../seed";
import { CREW, studioState, type Running } from "./studio";
import { contentSettings, makeBrief } from "./plan";
import { jobOf } from "../command/jobs";
import type { ContentAsset, ContentDay } from "./types";

const D = "2027-03-10", run = (o: Partial<Running> = {}): Running => ({ now: new Date(`${D}T10:00:00`), jobs: [], edit: null, canSee: true, canWrite: true, ...o }), pic = (id: string, o: Partial<ContentAsset> = {}): ContentAsset => ({ id, kind: "image", file: id, original: id, bytes: 1, sha256: id, line: "coconut", shot: "product", note: "", rights: true, uploadedAt: "", source: "upload", quality: { flags: [], level: "good" }, used: [], ...o });
const world = (pics = 60) => { const s = seedStore(); s.inquiries = []; s.contentDays = []; s.settings.content = { ...contentSettings(s), platforms: ["ig-reel", "ig-feed", "tiktok"], perDay: 1 }; s.contentAssets = Array.from({ length: pics }, (_, i) => pic(`p${i}`)); return s; }, who = (st: ReturnType<typeof studioState>, id: string) => st.agents.find((a) => a.id === id)!;

test("the content team: every expert says what it does now; a running question belongs to the one who asked it", () => {
  const s = world(), st = studioState(s, D, run()); assert.deepEqual(st.agents.map((a) => a.id), CREW.map((c) => c.id)); assert.ok(st.agents.every((a) => a.mood === "idle" && a.note && a.more?.length)); assert.match(who(st, "eye").note, /60 files still to look at/); assert.equal(st.busy, false);
  for (const [task, desk] of [["content.sight", "eye"], ["content.look.asset", "eye"], ["content.look.final", "director"], ["idea.choose", "idea"], ["copy.write", "writer"], ["copy.check", "linguist"], ["review.ar", "linguist"]]) { const j = jobOf(task); assert.deepEqual([j.agent, j.desk], ["content", desk], task); assert.equal(who(studioState(s, D, run({ jobs: [{ id: 1, since: 0, ...j }] })), desk).mood, "working"); }
  s.contentDays = [makeBrief(s, D, "x")]; const e = studioState(s, D, run({ edit: { dayId: s.contentDays[0].id, since: 0, who: "writer" } })); assert.equal(who(e, "writer").mood, "working"); assert.match(who(e, "writer").note, /^Post 1: writes the texts/); assert.match(e.line, /Copywriter is working/); assert.equal(who(studioState(s, D, run({ edit: { dayId: "x", since: 0 } })), "editor").mood, "working");
  assert.match(who(studioState(s, D, run({ canWrite: false })), "writer").note, /fixed sentences/); s.settings.paused = { at: "x" } as never; assert.equal(who(studioState(s, D, run()), "idea").mood, "paused"); assert.match(studioState(s, D, run()).line, /^Paused/);
});

test("the content team: it raises a hand only when the owner is needed: an OK, a held post, a post to upload, new pictures", () => {
  const s = world(), d: ContentDay = { ...makeBrief(s, D, "x"), status: "awaiting-owner" }; s.contentDays = [d]; let st = studioState(s, D, run()); assert.deepEqual([who(st, "director").mood, who(st, "director").note], ["waiting", "Post 1 waits for your OK"]); assert.equal(who(st, "eye").mood, "idle");
  d.status = "approved"; d.held = { "ig-reel": "x" }; st = studioState(s, D, run()); assert.match(who(st, "director").note, /1 post held back/); assert.match(who(st, "publisher").note, /^Next: /); assert.equal(st.board[0].n, `0/${d.platforms.length}`);
  const few = world(4); st = studioState(few, D, run()); assert.equal(who(st, "eye").mood, "waiting"); assert.match(who(st, "eye").note, /Needs new pictures: .+ \(Coconut shisha charcoal\)/); assert.ok(st.board[1].hot && st.board[2].hot);
  few.contentAssets![0].sight = { at: "2027-01-01", model: "m", rule: 1, shows: "Boxes", scenes: ["boxes"], open: 2 }; const m = studioState(few, D, run()).memory; assert.deepEqual([m.seen, m.unseen, m.differs, m.rest], [1, 3, 1, 7]);
});
