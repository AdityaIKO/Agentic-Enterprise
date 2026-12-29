import { TEST_DIR } from "./test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { seedStore } from "../seed";
import { load, save, transact, propose } from "../store";
import { lineProduct } from "./lines";
import { makeBrief, contentSettings } from "./plan";
import { planEdit } from "./edit";
import { supervise } from "./review";
import { parsePicks, footageFeedback, numbers, ownerOrder, candidates, readFilter } from "./pick";
import { setFootage, clearFootage, footageFit, pickSummary } from "./footage";
import { packTimeline, srt, checkPolished } from "./capcut";
import { createBot, type Api } from "./telegram";
import type { ContentAsset, EditPlan, Render, Version } from "./types";
import type { Store } from "../types";

const A = (id: string, shot: ContentAsset["shot"], kind: ContentAsset["kind"] = "video", o: Partial<ContentAsset> = {}): ContentAsset => ({ id, kind, file: `assets/${id}`, original: `${id}.${kind === "image" ? "jpg" : kind === "music" ? "mp3" : "mp4"}`, bytes: 1, sha256: id, line: "coconut", shot, note: "", rights: true,
  uploadedAt: `2026-01-0${(+(id.replace(/\D/g, "") || 1) % 9) + 1}T00:00:00Z`, source: "upload", quality: { flags: [], level: "good", sharpness: 40, brightness: 120 }, w: 1080, h: 1920, duration: 8, hasAudio: false, used: [], ...o });
const LIB = (): ContentAsset[] => [A("e1", "ember"), A("p1", "product"), A("b1", "burn-test"), A("k2", "packing", "image", { w: 1080, h: 1350 }), A("l3", "loading"), A("m4", "other", "music", { line: "all" }), A("m5", "other", "music", { line: "all" })].map((a, i) => ({ ...a, uploadedAt: `2026-01-0${i + 1}T00:00:00Z` }));
const store = (): Store => { const s = seedStore(); s.contentAssets = LIB(); s.inquiries = []; return s; };
const ids = (plan: EditPlan) => plan.slots.map((x) => x.assetId).filter(Boolean) as string[];

test("picks: numbers in order, 'first N', '+ library'; other words are not a pick", () => {
  assert.deepEqual(parsePicks("3 2 1 7 first 3"), { nums: [3, 2, 1, 7], first: 3, plus: false });
  assert.deepEqual(parsePicks("12, 7, 3 + library"), { nums: [12, 7, 3], plus: true });
  assert.deepEqual(parsePicks("7 untuk pembuka 2 3"), { nums: [7, 2, 3], first: 7, plus: false });
  assert.deepEqual(parsePicks("first 5"), { nums: [5], first: 5, plus: false });
  for (const t of ["ok", "brighter please", "lebih terang", "/today", ""]) assert.equal(parsePicks(t), null, t);
});

test("change requests name clips: without, opening, only", () => {
  assert.deepEqual(footageFeedback("tanpa klip 4"), { remove: [4] });
  assert.deepEqual(footageFeedback("pakai klip 2 untuk pembuka"), { remove: [], first: 2 });
  assert.deepEqual(footageFeedback("only clip 1 and 3"), { remove: [], only: [1, 3] });
  assert.deepEqual(footageFeedback("without clip 2 and 5, brighter"), { remove: [2, 5] });
  assert.equal(footageFeedback("shorter please"), null);
});

test("library numbers are fixed: the oldest upload is #1, archived files keep their number", () => {
  const lib = LIB(), n = numbers(lib); assert.equal(n.get("e1"), 1); assert.equal(n.get("p1"), 2);
  lib[0].archived = true; assert.equal(numbers(lib).get("p1"), 2, "archiving does not renumber");
  assert.ok(!candidates(lib).some((a) => a.id === "e1"), "archived files are not offered");
  assert.ok(!candidates(lib).some((a) => a.kind === "music"), "music only with /footage music");
  assert.deepEqual(readFilter("packing"), { line: "any", shot: "packing" }); assert.deepEqual(readFilter("sawdust"), { line: "sawdust" }); assert.equal(readFilter("blah"), null);
});

test("editor: 'only these' cuts nothing else, in the owner's order, the opening shot opens both versions", () => {
  const s = store(), p = lineProduct("coconut", s.products), day = makeBrief(s, "2027-01-12", "x", { line: "coconut", angle: "burn" });
  day.footage = { ids: ["l3", "p1", "k2"], first: "p1", mode: "only", by: "owner", at: "" };
  for (const v of ["A", "B"] as const) {
    const plan = planEdit(day, p, "ig-reel", v, s.contentAssets!);
    assert.ok(ids(plan).every((id) => ["l3", "p1", "k2"].includes(id)), `${v}: only picks (${ids(plan)})`);
    assert.equal(plan.slots[0].assetId, "p1", `${v}: owner's opening shot`);
    assert.equal(plan.musicId, undefined, "silent: no music unless the owner ticks a track");
  }
  const first = planEdit(day, p, "ig-reel", "A", s.contentAssets!); assert.deepEqual([...new Set(ids(first))], ["p1", "l3", "k2"], "owner's order after the opening");
  day.footage = { ...day.footage, ids: [...day.footage.ids, "m5"] };
  assert.equal(planEdit(day, p, "ig-reel", "A", s.contentAssets!).musicId, "m5", "a track ticked for this post is the music"); assert.equal(planEdit({ ...day, params: { ...day.params, music: false } }, p, "ig-reel", "A", s.contentAssets!).musicId, undefined);
  assert.equal(planEdit(day, p, "ig-feed", "A", s.contentAssets!).slots[0].assetId, "k2", "pictures use a picked photo");
  // "plus": picks first, then the library fills in
  day.footage = { ids: ["l3"], mode: "plus", by: "owner", at: "" };
  const plus = planEdit(day, p, "ig-reel", "A", s.contentAssets!); assert.equal(plus.slots[0].assetId, "l3"); assert.ok(ids(plus).some((id) => id !== "l3"), "library fills the gaps");
  assert.equal(plus.musicId, undefined, "no library music by itself");
  // board fixes never swap the owner's picks
  day.footage = { ids: ["l3", "p1"], mode: "only", by: "owner", at: "" };
  assert.deepEqual([...new Set(ids(planEdit(day, p, "ig-reel", "A", s.contentAssets!, { ...day.params, avoid: ["l3"] })))].sort(), ["l3", "p1"], "avoid does not remove a pick");
  const lib = s.contentAssets!.map((a) => a.id === "l3" ? { ...a, quality: { ...a.quality, level: "warn" as const, flags: ["dark"] } } : a);
  const r: Render = { platform: "ig-reel", file: "x", kind: "video", plan: planEdit(day, p, "ig-reel", "A", lib) };
  const v: Version = { id: "V1A", variant: "A", round: 1, renders: [r], reviews: [{ role: "Asset manager", variant: "A", score: 3, pass: true, checks: [{ id: "ig-reel:quality", ok: false, level: "warn", note: "warn footage" }], notes: [] }], score: 3, createdAt: "" };
  assert.deepEqual(supervise([v], { library: lib, params: day.params, canRevise: true }).revise?.avoid, ["l3"], "without picks the board swaps it");
  assert.equal(supervise([v], { library: lib, params: day.params, canRevise: true, keep: ["l3", "p1"] }).revise, undefined, "with picks it does not");
});

test("choosing footage: refused files say why, another line changes the idea, a waiting version is withdrawn, too little footage is reported", () => {
  const s = store(); s.contentDays = []; s.settings.content = { ...contentSettings(s), platforms: ["ig-reel", "ig-feed"] };
  s.contentAssets!.push(A("s6", "product", "video", { line: "sawdust" }), A("x7", "product", "video", { rights: false }), A("y8", "product", "video", { quality: { flags: ["Too small"], level: "bad" } }));
  const date = "2027-01-12";
  assert.throws(() => setFootage(s, date, { ids: ["x7", "y8"], mode: "only", by: "owner" }), /not confirmed|quality/);
  const r = setFootage(s, date, { ids: ["s6", "x7", "m4"], mode: "only", by: "owner" });
  assert.deepEqual(r.refused.map((x) => x.id), ["x7"]); assert.deepEqual(r.day.footage!.ids, ["s6", "m4"]);
  assert.equal(r.day.line, "sawdust", "sawdust footage: the day is about sawdust"); assert.match(r.switched ?? "", /follows your footage/);
  assert.ok(s.audit.some((a) => a.event === "content.footage"));
  const fit = footageFit(s, r.day); assert.equal(fit.length, 1); assert.equal(fit[0].ok, true, "one 8 s clip and the end card reach the reel minimum");
  assert.match(pickSummary(s, r.day, r.refused), /Using 1 file\(s\): #\d+[\s\S]*Music: #\d+[\s\S]*Not used: #\d+, you have not confirmed/);
  s.contentAssets!.find((a) => a.id === "s6")!.duration = 1.5;
  assert.equal(footageFit(s, r.day)[0].ok, false, "a 1.5 s clip is too little for a reel"); assert.match(pickSummary(s, r.day), /too little footage/);
  // a version waiting for the owner is withdrawn when other footage is chosen
  const d = s.contentDays!.find((x) => x.date === date)!, prop = propose(s, { agent: "Content studio agent", level: 2, title: "Post", summary: "", action: { type: "publish_content", data: {} } });
  d.status = "awaiting-owner"; d.proposalId = prop.id;
  const again = setFootage(s, date, { ids: ["p1"], mode: "plus", by: "owner" }); assert.equal(again.reopened, true); assert.equal(d.status, "brief");
  assert.equal(s.proposals.find((x) => x.id === prop.id)!.status, "rejected"); assert.equal(d.line, "sawdust", "no line switch once a version exists");
  d.status = "editing"; assert.throws(() => setFootage(s, date, { ids: ["p1"], mode: "only", by: "owner" }), /edit is running/); d.status = "brief";
  clearFootage(s, date, "owner"); assert.equal(d.footage, undefined);
});

test("CapCut pack timeline and subtitles: text scenes move onto the next shot, the end card has no subtitle", () => {
  const plan = { platform: "ig-reel", variant: "A", w: 1080, h: 1920, kind: "video", lang: "en", seconds: 0, params: {} as never, slots: [
    { role: "hook", assetId: "a", start: 0, dur: 2, text: ["Hook"] }, { role: "card", start: 0, dur: 1.9, text: ["Line one", "Line two"] }, { role: "body", assetId: "b", start: 0, dur: 2.5, text: [] },
    { role: "proof", assetId: "c", start: 0, dur: 2, text: [] }, { role: "end", start: 0, dur: 2.5, text: ["Order now", "krakacoal.com"] }] } as EditPlan;
  const tl = packTimeline(plan); assert.deepEqual(tl.map((x) => [x.slot.role, x.start]), [["hook", 0], ["body", 2], ["proof", 4.5], ["end", 6.5]]);
  assert.deepEqual(tl[1].text, ["Line one", "Line two"]);
  assert.equal(srt(plan), "1\n00:00:00,000 --> 00:00:01,950\nHook\n\n2\n00:00:02,000 --> 00:00:04,450\nLine one\nLine two\n");
});

test("polished file checks: length, shape, resolution, loudness note", () => {
  assert.equal(checkPolished("ig-reel", { duration: 15, w: 1080, h: 1920, loudness: -14, blackSec: 0, bytes: 1, hasAudio: true }).ok, true);
  assert.match(checkPolished("ig-reel", { duration: 15, w: 1920, h: 1080, bytes: 1 }).fails[0], /9:16/);
  assert.match(checkPolished("ig-reel", { duration: 4, w: 1080, h: 1920, bytes: 1 }).fails[0], /at least 8 s/);
  assert.match(checkPolished("ig-story-video" as never, { duration: 20, w: 1080, h: 1920, bytes: 1 }).fails.join(), /at most|No video|needs/);
  assert.match(checkPolished("ig-reel", { duration: 15, w: 540, h: 960, bytes: 1 }).fails[0], /720p/);
  assert.match(checkPolished("ig-reel", { duration: 15, w: 1080, h: 1920, loudness: -24, bytes: 1, hasAudio: true }).notes[0], /quieter/);
});

// ------------------------------------------------------------------ Telegram
function mock() {
  const sent: { method: string; params: any }[] = []; let file: Buffer | null = null;
  const api: Api = { call: async (method, params) => { sent.push({ method, params }); if (method === "getFile") return { file_path: "x/f" }; return { ok: true }; }, download: async () => file! };
  return { api, sent, setFile: (b: Buffer) => { file = b; }, texts: () => sent.filter((x) => x.method === "sendMessage").map((x) => x.params.text as string), last: () => sent.filter((x) => x.method === "sendMessage").at(-1)!.params };
}
const msg = (text: string, extra: Record<string, unknown> = {}) => ({ update_id: 1, message: { chat: { id: 42 }, text, ...extra } });
const cb = (data: string) => ({ update_id: 2, callback_query: { id: "q", data, message: { chat: { id: 42 } } } });

test("telegram: /footage lists numbered footage with pictures, a numbers reply picks it, buttons fill from the library or start the edit", async () => {
  const { localDate } = await import("./day");
  const m = mock(), bot = createBot(m.api), date = localDate();
  transact((s) => { s.contentDays = []; s.contentAssets = []; s.settings.content = { ...contentSettings(s), telegram: { chatId: 42 }, platforms: ["ig-reel"] }; });
  // real thumbnails so the album can be sent
  const { ensureDirs, dirs } = await import("./media"); ensureDirs(); const sharp = (await import("sharp")).default;
  const lib = LIB().map((a) => ({ ...a, thumb: `thumbs/${a.id}.jpg` }));
  for (const a of lib) fs.writeFileSync(path.join(dirs.thumbs, `${a.id}.jpg`), await sharp({ create: { width: 48, height: 48, channels: 3, background: "#884422" } }).jpeg().toBuffer());
  transact((s) => { s.contentAssets = lib; });
  await bot.handle(msg("/footage"));
  assert.ok(m.sent.some((x) => x.method === "sendMediaGroup"), "thumbnails as an album");
  const list = m.texts().at(-1)!; assert.match(list, /#1 Ember/); assert.match(list, /Reply with the numbers/); assert.ok(!/Music ·/.test(list), "no music in the footage list");
  await bot.handle(msg("3 1 first 3"));
  let d = load().contentDays!.find((x) => x.date === date)!; assert.deepEqual(ownerOrder(d.footage!), ["b1", "e1"]); assert.equal(d.footage!.mode, "only");
  assert.match(m.last().text, /Using 2 file\(s\): #3 \(opening\), #1/); assert.deepEqual(m.last().reply_markup.inline_keyboard[0].map((b: { callback_data: string }) => b.callback_data), ["edit", "fill"]);
  await bot.handle(cb("fill")); assert.equal(load().contentDays!.find((x) => x.date === date)!.footage!.mode, "plus");
  await bot.handle(msg("/footage music")); assert.match(m.texts().at(-1)!, /Music you can use/);
  await bot.handle(msg("6")); d = load().contentDays!.find((x) => x.date === date)!; assert.ok(d.footage!.ids.includes("m4") || d.footage!.ids.includes("m5"), "the track joins the picks");
  assert.deepEqual(d.footage!.ids, ["b1", "e1", "m4"], "footage picks kept, the track added");
  await bot.handle(msg("99")); assert.match(m.texts().at(-1)!, /no #99/);
  await bot.handle(msg("/footage clear")); assert.equal(load().contentDays!.find((x) => x.date === date)!.footage, undefined);
  await bot.handle(msg("brighter")); assert.ok(!/Using/.test(m.texts().at(-1)!), "ordinary words are not picks");
});

test("telegram: after an upload the bot offers today's new files for the edit", async () => {
  const { localDate } = await import("./day");
  const m = mock(), bot = createBot(m.api), date = localDate(); const sharp = (await import("sharp")).default;
  transact((s) => { s.contentDays = []; s.contentAssets = []; s.settings.content = { ...contentSettings(s), telegram: { chatId: 42 }, platforms: ["ig-reel"] }; });
  m.setFile(await sharp({ create: { width: 1600, height: 1200, channels: 3, background: { r: 90, g: 60, b: 40 } } }).composite([{ input: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200"><g stroke="#fff" stroke-width="6">' + Array.from({ length: 40 }, (_, i) => `<line x1="${i * 40}" y1="0" x2="${1600 - i * 40}" y2="1200"/>`).join("") + "</g></svg>") }]).jpeg().toBuffer());
  await bot.handle(msg("", { document: { file_id: "f1", file_unique_id: "u1", file_size: 300000, file_name: "kiln.jpg" } }));
  await bot.handle(cb("line:coconut")); await bot.handle(cb("shot:product")); await bot.handle(cb("rights:yes"));
  assert.match(m.last().text, /^Added to the library as #1/); assert.match(m.last().text, /1 usable file\(s\) sent here today/);
  assert.deepEqual(m.last().reply_markup.inline_keyboard.flat().map((b: { callback_data: string }) => b.callback_data), ["use:only", "use:plus", "use:lib"]);
  await bot.handle(cb("use:only")); const d = load().contentDays!.find((x) => x.date === date)!;
  assert.deepEqual(d.footage?.ids, [load().contentAssets![0].id]); assert.equal(d.footage?.mode, "only"); assert.match(m.last().text, /Using 1 file/);
});

test("telegram: CapCut pack needs a final edit; a polished file must be small enough and come before the OK", async () => {
  const { localDate } = await import("./day");
  const m = mock(), bot = createBot(m.api), date = localDate();
  transact((s) => { s.settings.content = { ...contentSettings(s), telegram: { chatId: 42 } }; const d = makeBrief(s, date, new Date().toISOString(), { line: "coconut", angle: "burn" }); s.contentDays = [d]; });
  await bot.handle(msg("/capcut")); assert.match(m.texts().at(-1)!, /no finished video yet/);
  await bot.handle(msg("", { caption: "final", document: { file_id: "v", file_unique_id: "v", file_size: 30 * 1024 * 1024, file_name: "x.mp4" } })); assert.match(m.texts().at(-1)!, /up to 20 MB[\s\S]*Content page/);
  m.setFile(Buffer.from("not a video"));
  await bot.handle(msg("", { caption: "final", document: { file_id: "v", file_unique_id: "v2", file_size: 1000, file_name: "x.mp4" } })); assert.match(m.texts().at(-1)!, /Not used[\s\S]*no final edit waiting/);
  assert.equal(load().contentAssets!.some((a) => a.original === "x.mp4"), false, "a polished file never goes into the library");
});

// ------------------------------------------------------------------ real rendering: picks, CapCut pack, polished file, posting uses it
test("end to end with ffmpeg: only the chosen clips, the CapCut pack, a polished file replaces the cut and is what gets packaged", { timeout: 400000 }, async () => {
  const { ffmpeg } = await import("./media"); const { ingest } = await import("./library");
  const { runEdit, decideDay, contentTick, localDate } = await import("./day"); const { capcutPack, acceptPolished } = await import("./capcut");
  const src = path.join(TEST_DIR, "src2"); fs.mkdirSync(src, { recursive: true });
  const mk = (name: string, filter: string, extra: string[] = []) => ffmpeg(["-f", "lavfi", "-i", filter, ...extra, "-y", path.join(src, name)]);
  const enc = ["-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p"];
  await mk("a.mp4", "testsrc2=s=720x1280:d=5:r=30", enc); await mk("b.mp4", "testsrc=s=720x1280:d=5:r=30", enc); await mk("c.mp4", "smptebars=s=720x1280:d=5:r=30", enc);
  await mk("land.mp4", "testsrc2=s=1280x720:d=10:r=30", enc); await mk("tune.mp3", "sine=f=330:d=30");
  const s = load(); s.contentDays = []; s.contentAssets = []; s.inquiries = [];
  for (const [f, shot] of [["a.mp4", "ember"], ["b.mp4", "burn-test"], ["c.mp4", "product"], ["tune.mp3", "other"]] as const) assert.ok((await ingest(s, { name: f, data: fs.readFileSync(path.join(src, f)), line: f.endsWith("mp3") ? "all" : "coconut", shot, rights: true, source: "test" })).ok, f);
  const date = localDate();
  s.settings.content = { ...contentSettings(s), platforms: ["ig-reel"], seconds: 9, postTimes: { ...contentSettings(s).postTimes, "ig-reel": "00:00" }, telegram: { chatId: 42 } }; save(s);
  const byName = (n: string) => load().contentAssets!.find((a) => a.original === n)!.id, [a, b, c, tune] = ["a.mp4", "b.mp4", "c.mp4", "tune.mp3"].map(byName);
  transact((st) => setFootage(st, date, { ids: [b, a, tune], first: a, mode: "only", by: "owner" }));
  assert.ok(await runEdit(`CD-${date}`));
  let d = load().contentDays!.find((x) => x.date === date)!; assert.equal(d.status, "awaiting-owner", d.log.map((l) => l.text).join(" | "));
  const reel = d.versions.find((v) => v.id === d.chosen)!.renders.find((r) => r.platform === "ig-reel")!;
  assert.ok(!reel.error, reel.error); assert.ok(ids(reel.plan).every((id) => [a, b].includes(id)), "only the chosen clips"); assert.equal(reel.plan.slots[0].assetId, a, "chosen opening"); assert.equal(reel.plan.musicId, tune);
  assert.ok(!ids(reel.plan).includes(c));
  assert.ok(d.log.some((l) => /Cutting only the footage you chose/.test(l.text)));
  // the CapCut pack
  const pack = await capcutPack(load(), d); const z = fs.readFileSync(path.join(process.env.MEDIA_DIR!, pack.file));
  const names: string[] = []; for (let i = z.length - 22; i >= 0; i--) if (z.readUInt32LE(i) === 0x06054b50) { let p = z.readUInt32LE(i + 16); for (let k = 0; k < z.readUInt16LE(i + 10); k++) { const nl = z.readUInt16LE(p + 28), el = z.readUInt16LE(p + 30), cl = z.readUInt16LE(p + 32); names.push(z.subarray(p + 46, p + 46 + nl).toString()); p += 46 + nl + el + cl; } break; }
  assert.equal(names[0], "README.txt"); for (const n of ["endcard.png", "music.mp3", "captions_en.srt", "logo.png", "reference.mp4", "computer_use_prompt.txt"]) assert.ok(names.includes(n), `${n} in ${names}`);
  const shots = names.filter((n) => n.startsWith("shots/")); assert.ok(shots.length >= 3, `shots: ${shots}`); assert.match(shots[0], /^shots\/01_hook_n\d+\.mp4$/);
  assert.ok(names.some((n) => n.startsWith("captions/post_caption_")));
  assert.equal((await capcutPack(load(), d)).file, pack.file, "made once per version and platform");
  // a polished file: the wrong shape is refused; the right one replaces the cut and is what gets packaged after the OK
  const bad = await acceptPolished(d.id, undefined, fs.readFileSync(path.join(src, "land.mp4")), "land.mp4", "owner (Telegram)"); assert.equal(bad.ok, false); assert.match(bad.fails[0], /9:16/);
  await mk("polished.mp4", "testsrc=s=1080x1920:d=12:r=30", enc);
  const good = await acceptPolished(d.id, "ig-reel", fs.readFileSync(path.join(src, "polished.mp4")), "polished.mp4", "owner (Telegram)");
  assert.equal(good.ok, true, good.fails.join("; ")); assert.ok(good.notes.some((n) => /no sound/.test(n)), "a silent export gets a note");
  d = load().contentDays!.find((x) => x.date === date)!; const r2 = d.versions.find((v) => v.id === d.chosen)!.renders.find((r) => r.platform === "ig-reel")!;
  assert.equal(r2.polished?.by, "owner (Telegram)"); assert.equal(r2.polished?.original, reel.file); assert.match(r2.file, /polished/);
  assert.match(load().proposals.find((p) => p.id === d.proposalId)!.detail ?? "", /Polished in CapCut/); assert.ok(load().audit.some((x) => x.event === "content.polished"));
  transact((st) => decideDay(st, d.id, "approved"));
  const late = await acceptPolished(d.id, "ig-reel", fs.readFileSync(path.join(src, "polished.mp4")), "polished.mp4", "owner"); assert.match(late.fails[0], /already approved/);
  await contentTick(new Date(`${date}T12:00:00`));
  const pkg = path.join(process.env.MEDIA_DIR!, "packages", date, "ig-reel"), mp4 = fs.readdirSync(pkg).find((f) => f.endsWith(".mp4"))!;
  assert.equal(fs.statSync(path.join(pkg, mp4)).size, fs.statSync(path.join(src, "polished.mp4")).size, "the polished file is what goes out");
});

test("the short data path of .env.example works: pictures are handed out, and nothing outside the media folder is", async () => {
  const { spawnSync } = await import("node:child_process"), { pathToFileURL } = await import("node:url"), { createRequire } = await import("node:module"), os = await import("node:os");
  const line = fs.readFileSync(path.join(process.cwd(), ".env.example"), "utf8").match(/^DATA_FILE=(.*)$/m)![1]; assert.ok(!path.isAbsolute(line), "the case this test is about");
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "kc-short-"))), mod = (f: string) => pathToFileURL(path.join(process.cwd(), f)).href, env = { ...process.env, DATA_FILE: line, MEDIA_DIR: "", TSX_TSCONFIG_PATH: path.join(process.cwd(), "tsconfig.json") };
  const code = `const m = await import(${JSON.stringify(mod("src/lib/content/media.ts"))}), { GET } = await import(${JSON.stringify(mod("src/app/api/content/file/route.ts"))}), fs = await import("node:fs"), path = await import("node:path"); m.ensureDirs(); const t = path.join(m.dirs.thumbs, "a.jpg"); fs.writeFileSync(t, "0123456789");
    const get = (p, h = {}) => GET(new Request("http://x/?p=" + encodeURIComponent(p), { headers: h })), a = await get(m.rel(t)), b = await get(m.rel(t), { range: "bytes=2-4" }); console.log(JSON.stringify([a.status, await a.text(), b.status, await b.text(), b.headers.get("content-range"), (await get("../store.json")).status, (await get("thumbs/none.jpg")).status, m.MEDIA_DIR]));`;
  const file = path.join(dir, "t.mts"); fs.writeFileSync(file, code); const r = spawnSync(process.execPath, ["--import", pathToFileURL(createRequire(path.join(process.cwd(), "package.json")).resolve("tsx")).href, file], { cwd: dir, env, encoding: "utf8" });
  assert.deepEqual(JSON.parse(r.stdout || JSON.stringify(r.stderr.slice(-600))), [200, "0123456789", 206, "234", "bytes 2-4/10", 400, 404, path.join(dir, "data", "media")]); fs.rmSync(dir, { recursive: true, force: true });
});
