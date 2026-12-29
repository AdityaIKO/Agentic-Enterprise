import "./test-env";
import { before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { dirs, ensureDirs, ffmpeg, frameAt, probe, rel } from "./media";
import { dropSound, hushTick, outLoud, ownSound } from "./hush";
import { ingest } from "./library";
import { contentTick, localDate, markPosted, outlet, release } from "./day";
import { defaultContentSettings, makeBrief } from "./plan";
import { load, propose, transact } from "../store";
import type { ContentAsset, EditPlan, Render } from "./types";
import type { PlatformId } from "../agents/content";

// Real files with a tone as "the clip's own sound". Runs with the video program of Linux and of a Mac (see .github/workflows/guard.yml).
const src = () => path.join(dirs.renders, "hush-src"), at = (n: string) => path.join(src(), n), V = ["-f", "lavfi", "-i", "testsrc2=s=360x640:d=2:r=30"], SND = ["-f", "lavfi", "-i", "sine=f=300:r=48000", "-shortest"], H = ["-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p"];
const loud = async (f: string) => +([...(await ffmpeg(["-i", f, "-af", "ebur128", "-vn", "-f", "null", "-"])).matchAll(/I:\s*(-?[\d.]+) LUFS/g)].pop()?.[1] ?? -99);
let webm = false;
before(async () => { ensureDirs(); fs.mkdirSync(src(), { recursive: true }); await ffmpeg([...V, ...SND, ...H, "-y", at("a.mp4")]);
  await Promise.all([ffmpeg(["-display_rotation", "90", "-i", at("a.mp4"), "-c", "copy", "-y", at("turned.mov")]), ffmpeg([...V, ...H, "-y", at("still.mp4")]), ffmpeg([...V, ...SND, "-c:v", "libvpx", "-deadline", "realtime", "-c:a", "libopus", "-y", at("b.webm")]).then(() => { webm = true; }, () => undefined)]); });

test("the sound goes, every picture stays, and a file that cannot be read stays as it is", async () => {
  for (const [n, track] of [["a.mp4", false], ["a.mp4", true], ["turned.mov", false], ...(webm ? [["b.webm", false]] : [])] as [string, boolean][]) {
    const f = at(`copy-${track}-${n}`); fs.copyFileSync(at(n), f); const was = await probe(f), pic = await frameAt(f, 1); assert.ok(was.hasAudio); const r = await dropSound(f, { track }), now = await probe(f);
    assert.equal(now.hasAudio, track, n); assert.deepEqual([now.w, now.h, now.rotation], [was.w, was.h, was.rotation], `${n}: shape and turn`); assert.ok(Math.abs(now.duration! - was.duration!) < 0.1); assert.equal(r.bytes, fs.statSync(f).size); assert.ok((await frameAt(f, 1)).equals(pic), `${n}: the same picture`); if (track) assert.ok((await loud(f)) < -60, "an empty track"); else assert.ok(r.bytes < fs.statSync(at(n)).size, "smaller");
  }
  const bad = at("bad.mp4"); fs.writeFileSync(bad, "not a video"); await assert.rejects(dropSound(bad)); assert.equal(fs.readFileSync(bad, "utf8"), "not a video"); const cut = at("cut.mp4"); fs.writeFileSync(cut, fs.readFileSync(at("a.mp4")).subarray(0, 9000)); const size = fs.statSync(cut).size; await assert.rejects(dropSound(cut)); assert.equal(fs.statSync(cut).size, size); assert.deepEqual(fs.readdirSync(src()).filter((x) => x.endsWith(".quiet")), [], "nothing left behind");
});

test("a new clip enters the library without its sound; the same clip again is still refused", async () => {
  const s = structuredClone(load()), data = fs.readFileSync(at("a.mp4")), up = { name: "a.mp4", data, line: "coconut", shot: "product", rights: true } as const; s.contentAssets = [];
  const r = await ingest(s, up); assert.ok(r.ok); const f = path.join(dirs.assets, path.basename(r.asset.file)); assert.equal(r.asset.hasAudio, false); assert.equal((await probe(f)).hasAudio, false); assert.equal(r.asset.bytes, fs.statSync(f).size); assert.ok(r.asset.bytes < data.length); const again = await ingest(s, { ...up, name: "b.mp4" }); assert.ok(!again.ok && /Already in the library/.test(again.error));
});

test("finished videos: nothing is sent before the sound is out, music too; what is online and the owner's own cut stay", async () => {
  const today = localDate(), was = { ...outlet }, dir = path.join(dirs.renders, `CD-${today}`), put = (n: string, from = "a.mp4") => { fs.mkdirSync(dir, { recursive: true }); const f = path.join(dir, n); fs.copyFileSync(at(from), f); return rel(f); }, sent: { p: PlatformId; quiet: boolean }[] = [], abs = (f: string) => path.join(dirs.renders, "..", f);
  const plan = (platform: PlatformId, musicId?: string): EditPlan => ({ platform, variant: "A", w: 360, h: 640, kind: "video", slots: [], musicId, lang: "en", seconds: 2, params: { pace: 1, brightness: 0, textScale: 1, music: true } }), R = (platform: PlatformId, file: string, o: Partial<Render> = {}): Render => ({ platform, file, kind: "video", plan: plan(platform), measured: { bytes: 1, w: 360, h: 640, loudness: -14 }, ...o });
  const reel = put("reel.mp4"), tik = put("tik.mp4"), online = put("online.mp4"), own = put("own.mp4"), tune = put("tune.mp4"), broken = put("broken.mp4"); fs.writeFileSync(abs(broken), "x"); const clip = path.join(dirs.assets, "clip.mp4"); fs.copyFileSync(at("a.mp4"), clip);
  transact((s) => {
    s.settings.content = { ...defaultContentSettings(), on: true, briefTime: "23:59", editTime: "23:59", platforms: ["ig-reel", "fb-reel", "tiktok", "yt-short", "yt-video"], autoPost: ["ig-reel", "fb-reel", "yt-short", "yt-video"] }; s.contentAssets = [{ id: "c1", kind: "video", file: rel(clip), original: "clip.mp4", bytes: fs.statSync(clip).size, sha256: "x", line: "coconut", shot: "product", note: "", rights: true, uploadedAt: "", source: "upload", quality: { flags: [], level: "good" }, used: [], hasAudio: true, duration: 2 } as unknown as ContentAsset];
    const d = makeBrief(s, today, `${today}T00:00:00Z`, { slot: 1 }), p = propose(s, { agent: "Content studio agent", level: 2, title: "Post", summary: "", detail: "x", action: { type: "publish_content", data: { dayId: d.id } } }); p.status = "approved"; d.platforms = (["ig-reel", "fb-reel", "tiktok", "yt-short", "yt-video", "fb-story-video", "ig-story-video"] as PlatformId[]).map((platform) => ({ platform, time: "00:00" }));
    d.versions = [{ id: "V1F", variant: "A", round: 1, renders: [R("ig-reel", reel), R("fb-reel", reel), R("tiktok", tik), R("yt-short", online), R("yt-video", broken), R("fb-story-video", own, { polished: { at: "", by: "owner", original: "", notes: [] } }), R("ig-story-video", tune, { plan: plan("ig-story-video", "m1") })], reviews: [], score: 1, createdAt: "" }];
    d.chosen = "V1F"; d.status = "approved"; d.proposalId = p.id; d.packaged = { tiktok: "x", "yt-short": "x", "fb-story-video": "x", "ig-story-video": "x" }; d.published = { "yt-short": { t: new Date().toISOString(), url: "https://youtu.be/x" } }; s.contentDays = [d];
  });
  const day = () => load().contentDays![0], r = (p: PlatformId) => day().versions[0].renders.find((x) => x.platform === p)!, wait = async (ok: () => boolean) => { for (let i = 0; i < 100 && !ok(); i++) await new Promise((x) => setTimeout(x, 100)); assert.ok(ok()); };
  try {
    Object.assign(outlet, { connections: () => ({ meta: true, youtube: true, linkedin: false }), send: async (p: { platform: PlatformId; file: string }) => { const q = (await loud(abs(p.file))) < -60; sent.push({ p: p.platform, quiet: q }); return { id: p.platform, url: "https://example.com" }; } });
    await contentTick(); assert.equal(sent.length, 0, "the first pass sends nothing"); await wait(() => r("ig-reel").sound === "none" && r("yt-video").sound === "kept" && load().contentAssets![0].hasAudio === false);
    await contentTick(); await wait(() => sent.length > 0); assert.ok(sent.every((x) => x.quiet)); assert.ok(sent.some((x) => x.p === "ig-reel" || x.p === "fb-reel")); assert.ok(!sent.some((x) => x.p === "yt-video")); assert.match(day().held!["yt-video"]!, /sound is still in it/); assert.equal(r("fb-reel").sound, "none", "two channels, one file");
    assert.equal((await probe(clip)).hasAudio, false); assert.equal(load().contentAssets![0].bytes, fs.statSync(clip).size);
    assert.ok((await loud(abs(tik))) < -60); const copy = path.join(dirs.packages, today, "tiktok", fs.readdirSync(path.join(dirs.packages, today, "tiktok")).find((x) => x.endsWith(".mp4"))!); assert.ok((await loud(copy)) < -60, "the copy for the owner too");
    assert.ok((await loud(abs(tune))) < -60, "library music goes too"); for (const f of [online, own]) assert.ok((await loud(abs(f))) > -40, `${f} is left alone`); assert.deepEqual(outLoud(load()).map((x) => [x.id.split(":")[1], x.url, x.music]), [["yt-short", "https://youtu.be/x", false]]);
    assert.equal(await hushTick(() => undefined), 0, "done once"); transact((s) => release(s, day().id, "yt-video")); assert.equal(r("yt-video").sound, "ok", "the owner may let it go"); assert.ok(!ownSound(r("yt-video"))); transact((s) => markPosted(s, day().id, "tiktok", true)); assert.equal(outLoud(load()).length, 1);
  } finally { Object.assign(outlet, was); }
});
