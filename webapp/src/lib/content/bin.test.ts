import "./test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { load, transact } from "../store";
import { seedStore } from "../seed";
import { BIN_DAYS, binAssets, binDue, eraseAssets, restoreAssets } from "./library";
import { ensureDirs, mediaPath } from "./media";
import { candidates, numbers, whyNotUsable } from "./pick";
import { usable, duplicateOf } from "./assets";
import { contentTick, localDate, ensureBrief, jobRunning } from "./day";
import { capcutPack } from "./capcut";
import { POST } from "../../app/api/content/assets/bin/route";
import type { ContentAsset, ContentDay } from "./types";

const DAY = 86400000, A = (id: string, o: Partial<ContentAsset> = {}): ContentAsset => ({ id, kind: "image", file: `assets/${id}.jpg`, thumb: `thumbs/${id}.jpg`, original: `${id}.jpg`, bytes: 1, sha256: id, line: "coconut", shot: "product", note: "", rights: true, uploadedAt: `2026-01-0${id.slice(1)}T00:00:00Z`, source: "upload", quality: { flags: [], level: "good" }, w: 1080, h: 1350, used: [], ...o });
const setup = (n = 4) => { ensureDirs(); return transact((s) => { const seed = seedStore(); Object.assign(s, { contentAssets: [], contentDays: [], proposals: [], inquiries: [], products: seed.products, settings: seed.settings }); for (let i = 1; i <= n; i++) { const a = A(`a${i}`); s.contentAssets!.push(a); for (const f of [a.file, a.thumb!]) fs.writeFileSync(mediaPath(f), "x"); } return s; }); };
const on = (id: string) => load().contentAssets!.find((a) => a.id === id)!, there = (id: string) => [on(id).file, on(id).thumb!].map((f) => fs.existsSync(mediaPath(f)));
const post = async (b: unknown) => { const r = await POST(new Request("http://x", { method: "POST", body: JSON.stringify(b) })); return { status: r.status, j: await r.json() }; };

test("delete: out of the library at once, the file waits in the bin, numbers stay, and it can come back", async () => {
  setup(); const r = await post({ act: "delete", ids: ["a2", "a3", "nope", "a2"] }); assert.deepEqual([r.status, r.j.done], [200, ["a2", "a3"]]);
  const lib = load().contentAssets!; assert.deepEqual(usable(lib, { line: "coconut" }).map((a) => a.id).sort(), ["a1", "a4"]); assert.ok(!candidates(lib).some((a) => a.id === "a2")); assert.match(whyNotUsable(on("a2"))!, /bin/); assert.equal(numbers(lib).get("a4"), 4); assert.deepEqual(there("a2"), [true, true]);
  assert.equal(duplicateOf({ sha256: "a2", kind: "image" }, lib), null, "the same photo may be uploaded again"); assert.deepEqual((await post({ act: "restore", ids: ["a2"] })).j.done, ["a2"]); assert.equal(on("a2").archived, undefined); assert.ok(load().audit.some((a) => a.event === "asset.deleted"));
  transact((s) => { s.contentAssets!.push(A("a5", { sha256: "a3" })); }); const again = await post({ act: "restore", ids: ["a3"] }); assert.equal(again.status, 409); assert.match(again.j.error, /in the library again as #5/);
});

test("erase: only what is in the bin, files and thumbnail go, the record stays", async () => {
  setup(); assert.deepEqual((await post({ act: "erase", ids: ["a1"] })).j.done, [], "still in the library"); assert.deepEqual(there("a1"), [true, true]);
  await post({ act: "delete", ids: ["a1"] }); assert.deepEqual((await post({ act: "erase", ids: ["a1"] })).j.done, ["a1"]); assert.deepEqual(there("a1"), [false, false]); assert.ok(on("a1").gone); assert.equal(numbers(load().contentAssets!).get("a2"), 2);
  assert.match((await post({ act: "restore", ids: ["a1"] })).j.error, /cannot come back/); for (const b of [{}, { act: "delete" }, { act: "constructor", ids: ["a2"] }, { act: "delete", ids: [] }]) assert.equal((await post(b)).status, 400);
});

test("the bin empties itself after 30 days; hidden files without a date stay", async () => {
  setup(); transact((s) => { const [a, b, c] = s.contentAssets!; a.archived = b.archived = c.archived = true; a.deletedAt = new Date(Date.now() - (BIN_DAYS + 1) * DAY).toISOString(); b.deletedAt = new Date(Date.now() - (BIN_DAYS - 1) * DAY).toISOString(); s.settings.content = { ...(s.settings.content ?? {}), on: false } as never; });
  assert.deepEqual(binDue(load()), ["a1"]); (globalThis as { __binAt?: number }).__binAt = 0; await contentTick(); assert.deepEqual(["a1", "a2", "a3"].map((x) => there(x)[0]), [false, true, true]); assert.deepEqual(binDue(load()), []);
});

test("today's choice, look-alike marks and posts that wait follow a deletion; nothing is deleted under the editor's hands", () => {
  setup(); transact((s) => {
    const d = ensureBrief(s, localDate()); d.line = "coconut"; d.footage = { ids: ["a1", "a2"], first: "a1", mode: "only", by: "owner", at: "" }; s.contentAssets![2].quality = { flags: ["Looks like a4.jpg (a4)"], level: "warn" };
    d.status = "editing"; const r = binAssets(s, ["a1", "a4"]); assert.deepEqual(r.done, ["a4"]); assert.match(r.refused[0], /#1 may be in the posts that are being edited/); assert.deepEqual(s.contentAssets![2].quality, { flags: [], level: "good" });
    d.footage = undefined; assert.equal(binAssets(s, ["a3"]).done.length, 0, "without a choice the editor may take anything of this product"); s.contentAssets!.push(A("a6", { line: "halaban" })); assert.deepEqual(binAssets(s, ["a6"]).done, ["a6"]);
    d.status = "awaiting-owner"; d.footage = { ids: ["a1", "a2"], first: "a1", mode: "only", by: "owner", at: "" }; d.chosen = "V1"; d.versions = [{ id: "V1", renders: [{ platform: "ig-feed", kind: "image", file: "x", plan: { slots: [{ assetId: "a1" }] } }] }] as never;
    const w = binAssets(s, ["a1"]); assert.match(w.note!, /#1 is still in posts that have not gone out/); assert.deepEqual([d.footage?.ids, d.footage?.first], [["a2"], undefined]); assert.equal(binAssets(s, ["a2"]).note, undefined); assert.equal(d.footage, undefined, "an empty choice is no choice");
  });
});

test("a CapCut pack of a video whose clip is erased says so", async () => {
  setup(); const s = load(), d = { date: "2026-01-01", chosen: "V1", platforms: [{ platform: "ig-reel", time: "16:00" }], versions: [{ id: "V1", renders: [{ platform: "ig-reel", kind: "video", file: "renders/x.mp4", plan: { slots: [{ role: "hook", assetId: "a1", start: 0, dur: 1, text: [] }] } }] }] } as unknown as ContentDay;
  s.contentAssets![0].archived = s.contentAssets![0].gone = true; await assert.rejects(() => capcutPack(s, d), /#1 was erased/);
});

test("an edit that a restart cut off goes on at once, one that runs is left alone", async () => {
  setup(0); const at = (ms: number) => transact((s) => { s.settings.content = undefined; s.contentDays = []; const d = ensureBrief(s, "2026-01-02"); d.status = "editing"; d.log = [{ t: new Date(Date.now() - ms).toISOString(), who: "Editor", text: "Editing started" }] as never; }), g = globalThis as { __contentJob?: unknown }, st = () => load().contentDays!.find((d) => d.date === "2026-01-02")!.status;
  at(process.uptime() * 1000 + 60000); g.__contentJob = { dayId: "CD-2026-01-02", since: 1 }; await contentTick(); assert.equal(st(), "editing", "it is being worked on"); g.__contentJob = { dayId: "other", since: 1 };
  await contentTick(); assert.equal(st(), "brief", "begun before this start"); at(0); await contentTick(); assert.equal(st(), "editing", "just begun"); g.__contentJob = null; assert.equal(jobRunning(), null);
});
