import "./test-env";
import { before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { dirs, ensureDirs, ffmpeg, probe, rel } from "./media";
import { renderPlan } from "./render";
import { brokenOf, contentTick, localDate, outlet, remake } from "./day";
import { contentSettings, defaultContentSettings, makeBrief } from "./plan";
import { load, propose, transact } from "../store";
import type { ContentAsset, EditPlan, EditSlot, Render } from "./types";

// Real renders with every kind of file a phone or a camera gives, in small. ffmpeg-static brings another ffmpeg to each kind of computer (a Mac with an Apple
// chip gets 6.0, Linux 7.0), and they do not forgive the same things: these run on both (see .github/workflows/guard.yml).
const A: Record<string, ContentAsset> = {}, src = () => path.join(dirs.renders, "src");
async function make(id: string, args: string[], o: Partial<ContentAsset> = {}, ext = "mp4") {
  const f = path.join(src(), `${id}.${ext}`); await ffmpeg([...args, "-y", f]); const image = ext === "jpg", p = image ? {} : await probe(f);
  A[id] = { id, file: rel(f), kind: ext === "mp3" ? "music" : image ? "image" : "video", original: `${id}.${ext}`, shot: "product", bytes: 1, sha256: id, line: "hardwood", note: "", rights: true, uploadedAt: "2026-01-01T00:00:00Z", source: "upload", quality: { flags: [], level: "good" }, used: [], w: 360, h: 640, ...p, ...o } as unknown as ContentAsset;
}
const pic = (f: string) => ["-f", "lavfi", "-i", f], sound = (f: string) => ["-f", "lavfi", "-i", f, "-shortest"], H264 = ["-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p"];
before(async () => {
  ensureDirs(); fs.mkdirSync(src(), { recursive: true }); const S = "testsrc2=s=360x640:d=2";
  await Promise.all([
    make("photo", [...pic("testsrc2=s=720x1280"), "-frames:v", "1"], {}, "jpg"), make("photo2", [...pic("smptebars=s=900x600"), "-frames:v", "1"], { w: 900, h: 600 }, "jpg"),
    make("stereo", [...pic(`${S}:r=30`), ...sound("sine=f=300:r=48000,aformat=channel_layouts=stereo"), ...H264]), make("mono", [...pic(`${S}:r=30`), ...sound("sine=f=300:r=44100"), ...H264, "-ac", "1"]), make("silent", [...pic(`${S}:r=30`), ...H264]),
    make("fast", [...pic(`${S}:r=60`), ...sound("sine=f=500:r=48000"), ...H264]), make("film", [...pic(`${S}:r=24000/1001`), ...H264]), make("wide", [...pic("testsrc=s=640x360:d=2:r=30"), ...sound("sine=f=400:r=22050"), ...H264], { w: 640, h: 360 }), make("short", [...pic("testsrc2=s=360x640:d=0.5:r=30"), ...sound("sine=f=300:r=48000"), ...H264]),
    make("uneven", [...pic(`${S}:r=30`), "-vf", "select='not(mod(n,3))+lt(n,15)'", "-fps_mode", "vfr", ...H264]), make("music", pic("sine=f=220:d=12"), {}, "mp3"),
  ]);
  const turned = path.join(src(), "raw.mp4"); await ffmpeg([...pic("testsrc2=s=640x360:d=2:r=30"), ...sound("sine=f=300:r=48000"), ...H264, "-y", turned]); await make("turned", ["-display_rotation", "90", "-i", turned, "-c", "copy"]);          // held upright: stored lying down with a note to turn it
  await make("hdr", [...pic(`${S}:r=30`), ...sound("sine=f=300:r=48000"), "-c:v", "libx265", "-preset", "ultrafast", "-x265-params", "log-level=none", "-pix_fmt", "yuv420p10le", "-tag:v", "hvc1", "-color_primaries", "bt2020", "-color_trc", "arib-std-b67", "-colorspace", "bt2020nc"]).catch(() => undefined);   // how an iPhone films; not every ffmpeg can write it
});
const slot = (id: string, dur: number, text: string[] = [], o: Partial<EditSlot> = {}): EditSlot => ({ role: "body", assetId: id, start: 0, dur, text, still: A[id]?.kind === "image" || undefined, ...o });
async function cut(name: string, look: "soft" | "box", slots: EditSlot[], musicId?: string) {
  const s = slots.map((x, i) => ({ ...x, role: i === 0 ? "hook" : i === slots.length - 1 ? "end" : x.role })) as EditSlot[], seconds = s.reduce((a, x) => a + x.dur, 0);
  const plan = { platform: "ig-reel", variant: "A", w: 540, h: 960, kind: "video", slots: s, musicId, lang: "en", seconds, params: { pace: 1, brightness: 0, textScale: 1, music: !!musicId, look }, ...(look === "soft" ? { look } : {}) } as EditPlan;
  const r = await renderPlan(plan, Object.values(A), path.join(dirs.renders, name)); assert.equal(r.error, undefined, `${name} (${look}): ${r.error}`); assert.ok(Math.abs(r.measured!.duration! - seconds) < 0.2, `${name} (${look}): ${r.measured!.duration} s instead of ${seconds}`); assert.equal(r.measured!.hasAudio, true, name); assert.deepEqual([r.measured!.w, r.measured!.h], [540, 960]); return r;
}
const both = (name: string, slots: () => EditSlot[], music?: string) => Promise.all((["soft", "box"] as const).map((l) => cut(`${name}-${l}`, l, slots(), music)));

test("only photos and clips without sound: a video with a silent track", async () => {
  await both("photos", () => [slot("photo", 1, ["How long", "does it burn?"]), slot("photo2", 1.2, ["5 to 8 hours"]), slot("photo", 1, ["krakacoal.com"])]); await both("silent", () => [slot("silent", 1, ["Loading day"]), slot("photo", 1), slot("silent", 1, ["krakacoal.com"])]);
});
test("stereo, mono and no sound in one video", async () => { const [r] = await both("mixed", () => [slot("stereo", 1, ["One"]), slot("silent", 0.8), slot("mono", 1, ["Two"]), slot("photo", 0.8), slot("wide", 1, ["End"])]); assert.ok((r.measured!.loudness ?? -99) < -60, "the clips' own sound is never used"); assert.equal(r.sound, "none"); });
test("music under photos and clips", async () => { const [r] = await both("music", () => [slot("photo", 1, ["One"]), slot("stereo", 1), slot("silent", 1, ["End"])], "music"); assert.ok(r.measured!.loudness! > -30); });
test("every speed, a turned phone, uneven frames, a clip that is shorter than its place", async () => {
  await Promise.all([both("speeds", () => [slot("fast", 1, ["One"]), slot("film", 1), slot("uneven", 1, ["End"])]), both("turned", () => [slot("turned", 1, ["One"]), slot("short", 1.2), slot("photo", 0.8, ["End"])])]);
});
test("footage in the wide colours of a new iPhone", async (t) => { if (!A.hdr) return t.skip("this ffmpeg cannot write such a file"); await both("hdr", () => [slot("hdr", 1, ["One"]), slot("photo", 0.8), slot("hdr", 1, ["End"])]); });
test("a broken file: the reason is said, not the last lines of the log", async () => {
  const f = path.join(src(), "broken.mp4"); fs.writeFileSync(f, "not a video"); await assert.rejects(ffmpeg(["-i", f, "-f", "null", "-"]), (e: Error) => /Invalid data|moov atom/.test(e.message) && e.message.length < 420);
  await assert.rejects(ffmpeg(["-f", "lavfi", "-i", "color=s=16x16:d=1", "-vf", "nosuchfilter=1", "-f", "null", "-"]), /nosuchfilter/);
});

test("files that could not be made are made again, alone; the rest of the day stays, and the posts go their way", async () => {
  const today = localDate(), was = outlet.connections, plan = (platform: "ig-reel" | "fb-reel"): EditPlan => ({ platform, variant: "A", w: 540, h: 960, kind: "video", slots: [slot("photo", 1, ["How long", "does it burn?"], { role: "hook" }), slot("silent", 1, ["krakacoal.com"], { role: "end" })], lang: "en", seconds: 2, params: { pace: 1, brightness: 0, textScale: 1, music: false, look: "soft" }, look: "soft" });
  const fine: Render = { platform: "ig-feed", file: A.photo.file, kind: "image", plan: { ...plan("ig-reel"), platform: "ig-feed", kind: "image" } }, bad = (p: "ig-reel" | "fb-reel"): Render => ({ platform: p, file: "", kind: "video", plan: plan(p), error: "ffmpeg failed: Cannot select channel layout" });
  const make = (status: "awaiting-owner" | "done", auto: boolean) => transact((s) => { s.contentAssets = Object.values(A); s.settings.content = { ...defaultContentSettings(), on: true, briefTime: "23:59", editTime: "23:59", platforms: ["ig-reel", "fb-reel", "ig-feed"] }; const d = makeBrief(s, today, `${today}T00:00:00Z`, { slot: 1 }), p = propose(s, { agent: "Content studio agent", level: 2, title: "Post", summary: "", detail: "1 file(s) ready. x", action: { type: "publish_content", data: { dayId: d.id } } }); p.status = status === "done" ? "approved" : "pending";
    d.versions = [{ id: "V1F", variant: "A", round: 1, renders: [bad("ig-reel"), bad("fb-reel"), fine], reviews: [], score: 1, createdAt: "" }]; d.chosen = "V1F"; d.status = status; d.proposalId = p.id; d.auto = auto || undefined; if (auto) d.held = { "ig-reel": "could not be made", "fb-reel": "could not be made" }; else if (status === "done") d.packaged = { "ig-reel": "x", "fb-reel": "x", "ig-feed": "x" }; s.contentDays = [d]; return d.id; });
  try {
    outlet.connections = () => ({ meta: false, youtube: false, linkedin: false }); let id = make("awaiting-owner", false); assert.equal(brokenOf(load().contentDays![0]).length, 2); assert.equal(await remake(id), 2);
    let d = load().contentDays![0], v = d.versions[0]; assert.equal(brokenOf(d).length, 0); assert.equal(d.status, "awaiting-owner", "it still waits for the owner"); assert.equal(v.renders[2].file, fine.file); assert.equal(v.renders[0].file, v.renders[1].file, "the Facebook reel shares the file"); assert.equal(v.renders[1].plan.platform, "fb-reel"); assert.ok(v.reviews.length > 3, "the board looked again"); assert.match(load().proposals[0].detail!, /^3 file/); assert.equal(await remake(id), 0, "nothing left to do");
    id = make("done", false); await remake(id); d = load().contentDays![0]; assert.equal(d.status, "approved", "a post of today that was handed over without its file comes again"); assert.deepEqual(Object.keys(d.packaged), ["ig-feed"]);
    id = make("done", true); transact((s) => { s.contentDays![0].log.forEach((l) => { l.t = "2020-01-01T00:00:00Z"; }); }); await contentTick(); for (let i = 0; i < 150 && brokenOf(load().contentDays![0]).length; i++) await new Promise((r) => setTimeout(r, 200)); d = load().contentDays![0]; assert.equal(brokenOf(d).length, 0, "by itself, after a start"); assert.ok(!/could not be made/.test(JSON.stringify(d.held ?? {}))); assert.ok(contentSettings(load()).on);
  } finally { outlet.connections = was; }
});
