import "./test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { graph, proof, metaConfig, clearMetaCache, MetaError, type Transport } from "../meta/graph";
import { checkMeta, plain, NEEDED } from "../meta/setup";
import { lookFor, publishTo } from "./publish";
import { shareUrl, checkShare } from "./share";
import { dirs, ensureDirs, rel } from "./media";

const cfg = { token: "TOKEN", secret: "SECRET", pageId: "PAGE1", version: "v25.0" };
/** A fake Meta: records each call and answers from a script keyed by method and path. */
function fake(answers: Record<string, unknown | ((q: URLSearchParams) => unknown)>) {
  const calls: { method: string; path: string; q: URLSearchParams; headers?: Record<string, string> }[] = [];
  const t: Transport = async (url, init) => {
    const u = new URL(url), q = init.method === "GET" ? u.searchParams : new URLSearchParams(init.body ?? "");
    const p = u.pathname.replace(/^\/v25\.0\//, ""), key = `${init.method} ${p}`; calls.push({ method: init.method, path: p, q, headers: init.headers });
    const a = answers[key] ?? answers[`${init.method} *${p.slice(p.lastIndexOf("/"))}`];
    if (a === undefined) return { status: 400, json: { error: { message: `unexpected ${key}`, code: 100 } } };
    return { status: 200, json: typeof a === "function" ? (a as (q: URLSearchParams) => unknown)(q) : a };
  };
  return { t, calls };
}

test("config: the new token name, the older one, and nothing without a token", () => {
  assert.equal(metaConfig({}), null);
  assert.equal(metaConfig({ META_ADS_TOKEN: "old" })!.token, "old");
  assert.equal(metaConfig({ META_TOKEN: "new", META_ADS_TOKEN: "old" })!.token, "new");
});

test("every call carries the token's appsecret_proof; Meta's error message comes through", async () => {
  const f = fake({ "GET me": { id: "1" } });
  await graph(cfg, "GET", "me", { fields: "id" }, { transport: f.t });
  assert.equal(f.calls[0].q.get("appsecret_proof"), proof("TOKEN", "SECRET"));
  assert.equal(f.calls[0].q.get("fields"), "id");
  await assert.rejects(graph(cfg, "GET", "nope", {}, { transport: f.t }), (e: MetaError) => /unexpected GET nope/.test(e.message) && e.code === 100);
});

test("Instagram reel: container, wait until processed, publish, permalink; signed with the Page token", async () => {
  clearMetaCache(); let polls = 0;
  const f = fake({
    "GET PAGE1": { access_token: "PAGETOKEN", instagram_business_account: { id: "IG1" } },
    "POST IG1/media": (q: URLSearchParams) => (assert.equal(q.get("media_type"), "REELS"), assert.equal(q.get("video_url"), "https://ops/x.mp4"), assert.equal(q.get("caption"), "Hello"), { id: "C1" }),
    "GET C1": () => ({ status_code: ++polls < 3 ? "IN_PROGRESS" : "FINISHED" }),
    "POST IG1/media_publish": (q: URLSearchParams) => (assert.equal(q.get("creation_id"), "C1"), { id: "M1" }),
    "GET M1": { permalink: "https://instagram.com/reel/abc" },
  });
  const r = await publishTo(cfg, "ig-reel", "https://ops/x.mp4", "Hello", { transport: f.t, wait: async () => undefined });
  assert.deepEqual(r, { id: "M1", url: "https://instagram.com/reel/abc" });
  assert.equal(polls, 3);
  assert.ok(f.calls.slice(1).every((c) => c.q.get("access_token") === "PAGETOKEN" && c.q.get("appsecret_proof") === proof("PAGETOKEN", "SECRET")));
});

test("Instagram story has no caption; a story picture uses image_url", async () => {
  clearMetaCache();
  const f = fake({ "GET PAGE1": { access_token: "PT", instagram_business_account: { id: "IG1" } }, "POST IG1/media": (q: URLSearchParams) => (assert.equal(q.get("media_type"), "STORIES"), assert.equal(q.get("caption"), null), assert.ok(q.get("image_url")), { id: "C2" }), "GET C2": { status_code: "FINISHED" }, "POST IG1/media_publish": { id: "M2" }, "GET M2": {} });
  assert.equal((await publishTo(cfg, "ig-story", "https://ops/x.jpg", "ignored", { transport: f.t })).id, "M2");
});

test("Facebook story picture: unpublished photo, then photo_stories; missing Instagram link and failed processing are clear errors", async () => {
  clearMetaCache();
  const f = fake({ "GET PAGE1": { access_token: "PT" }, "POST PAGE1/photos": (q: URLSearchParams) => (assert.equal(q.get("published"), "false"), { id: "P9" }), "POST PAGE1/photo_stories": (q: URLSearchParams) => (assert.equal(q.get("photo_id"), "P9"), { post_id: "S9", success: true }) });
  assert.equal((await publishTo(cfg, "fb-story", "https://ops/x.jpg", "", { transport: f.t })).id, "S9");
  await assert.rejects(publishTo(cfg, "ig-feed", "https://ops/x.jpg", "", { transport: f.t }), /No Instagram business account/);
  clearMetaCache();
  const g = fake({ "GET PAGE1": { access_token: "PT", instagram_business_account: { id: "IG1" } }, "POST IG1/media": { id: "C3" }, "GET C3": { status_code: "ERROR", status: "video too long" } });
  await assert.rejects(publishTo(cfg, "ig-reel", "https://ops/x.mp4", "", { transport: g.t, wait: async () => undefined }), /could not process the file: video too long/);
});

test("Instagram publishes and still answers with an error: found by its caption, by the state of the container, or left open", async () => {
  const base = { "GET PAGE1": { access_token: "PT", instagram_business_account: { id: "IG1" } }, "POST IG1/media": { id: "C7" }, "GET C7": { status_code: "FINISHED" } }, now = () => new Date().toISOString(), go = (more: Parameters<typeof fake>[0], platform: "ig-feed" | "ig-story-video" = "ig-feed") => { clearMetaCache(); return publishTo(cfg, platform, "https://ops/x.jpg", "How long  does it burn?\nMore", { transport: fake({ ...base, ...more }).t, wait: async () => undefined }); };
  assert.deepEqual(await go({ "GET IG1/media": () => ({ data: [{ id: "R", caption: "How long does it burn? More", media_type: "VIDEO", timestamp: now() }, { id: "M7", caption: "How long does it burn? More", media_type: "IMAGE", permalink: "https://i/p/7", timestamp: now() }] }) }), { id: "M7", url: "https://i/p/7" }, "the reel with the same words is not it");
  let polls = 0; assert.deepEqual(await go({ "GET C7": () => ({ status_code: ++polls > 1 ? "PUBLISHED" : "FINISHED" }), "GET IG1/stories": { data: [] } }, "ig-story-video"), { id: "C7" });
  await assert.rejects(go({ "GET IG1/media": { data: [{ id: "OLD", caption: "How long does it burn? More", media_type: "IMAGE", timestamp: "2026-01-01T00:00:00+0000" }] } }), (e: Error & { look?: string }) => e.look === "C7", "an old post with the same words is not it");
  clearMetaCache(); assert.equal(await lookFor(cfg, "ig-feed", { caption: "x", since: 0 }, fake({ "GET PAGE1": base["GET PAGE1"], "GET IG1/media": { data: [] } }).t), "not"); assert.equal(await lookFor(cfg, "ig-feed", { caption: "x", since: 0 }, fake({ "GET PAGE1": base["GET PAGE1"] }).t), "unknown");
});

test("share links: only renders, signed, and they expire", () => {
  ensureDirs(); const dir = path.join(dirs.renders, "d1"); fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "ig-reel-A.mp4"); fs.writeFileSync(file, "x"); const r = rel(file);
  const u = new URL(shareUrl(r, 600, "https://ops.example.com/", 1_000_000_000_000));
  assert.equal(u.origin + u.pathname, "https://ops.example.com/api/share");
  const [f, e, s] = ["f", "e", "s"].map((k) => u.searchParams.get(k));
  assert.equal(checkShare(f, e, s, 1_000_000_000_000), file);
  assert.equal(checkShare(f, e, s, 1_000_000_000_000 + 601_000), null, "expired");
  assert.equal(checkShare(f, e, s!.slice(0, -2) + "xx", 1_000_000_000_000), null, "bad signature");
  assert.throws(() => shareUrl(r, 60, ""), /PUBLIC_BASE_URL/);
});

test("post numbers: reach and interactions read with the Page token, both answer shapes", async () => {
  clearMetaCache();
  const { readInsights } = await import("./publish");
  const f = fake({ "GET PAGE1": { access_token: "PT", instagram_business_account: { id: "IG1" } }, "GET M1/insights": { data: [{ name: "reach", values: [{ value: 400 }] }, { name: "total_interactions", total_value: { value: 22 } }] } });
  assert.deepEqual(await readInsights(cfg, "M1", { transport: f.t }), { reach: 400, interactions: 22 });
  const call = f.calls.find((c) => c.path === "M1/insights")!; assert.equal(call.q.get("access_token"), "PT"); assert.equal(call.q.get("metric"), "reach,total_interactions");
});

test("setup check: finds the Page and its Instagram, names missing permissions and the end date; reads only", async () => {
  const scopes = [...NEEDED, "ads_management"], page = { id: "P1", name: "KrakaCoal", tasks: ["CREATE_CONTENT"], instagram_business_account: { id: "IG1", username: "krakacoal" } };
  const good = fake({ "GET me/accounts": { data: [page] }, "GET debug_token": { data: { scopes, expires_at: 0 } } });
  assert.deepEqual(await checkMeta(cfg, good.t), { pages: [{ id: "P1", name: "KrakaCoal", instagram: { id: "IG1", username: "krakacoal" }, canPost: true }], missing: [], helpful: ["instagram_manage_insights"], endsAt: undefined });
  assert.ok(good.calls.every((x) => x.method === "GET" && x.q.get("appsecret_proof") === proof("TOKEN", "SECRET")));
  const poor = await checkMeta(cfg, fake({ "GET me/accounts": { data: [{ id: "P2", tasks: ["ANALYZE"] }] }, "GET me/permissions": { data: [{ permission: "pages_show_list", status: "granted" }, { permission: "pages_manage_posts", status: "declined" }] } }).t);
  assert.deepEqual(poor.missing, NEEDED.filter((x) => x !== "pages_show_list")); assert.equal(poor.pages[0].canPost, false); assert.equal(poor.pages[0].name, "P2"); assert.deepEqual(poor.helpful, ["instagram_manage_insights", "ads_read"]);
  const ends = await checkMeta(cfg, fake({ "GET me/accounts": { data: [] }, "GET debug_token": { data: { scopes, expires_at: 1800000000 } } }).t);
  assert.equal(ends.endsAt?.toISOString().slice(0, 10), "2027-01-15"); assert.equal((await checkMeta(cfg, fake({ "GET me/accounts": {} }).t)).missing, null);
  assert.match(plain(new MetaError("Invalid appsecret_proof provided in the API argument", 100)), /app secret does not belong/); assert.match(plain(new MetaError("Error validating access token", 190)), /does not accept this token/); assert.match(plain(new TypeError("fetch failed")), /did not answer/);
});

test("where a post goes: by itself only when connected and switched on, by hand where KCMAS cannot post; a failed edit is explained in plain words", async () => {
  const { wayOut, whyFailed } = await import("./publish"), on = { autoPost: ["ig-reel", "tiktok", "yt-short"] as never[], ready: { meta: true, youtube: false, linkedin: true } };
  assert.deepEqual([wayOut("ig-reel", on), wayOut("ig-reel", { ...on, ready: { ...on.ready, meta: false } }), wayOut("ig-reel", { ...on, test: true }), wayOut("fb-feed", on)], ["auto", "could", "could", "could"]);
  for (const p of ["tiktok", "wa-status", "x-post"] as const) assert.equal(wayOut(p, on), "hand", p); assert.equal(wayOut("yt-short", on), "could", "switched on, not connected"); assert.equal(wayOut("linkedin", on), "could", "connected, not switched on");
  const f = (t: string) => whyFailed([{ text: "Editing started" }, { text: `Failed: ${t}` }]); assert.match(f("ffmpeg failed: [in#0 @ 0x1f] Error opening input: No such file or directory"), /could not open one of its files/); assert.match(f("spawn /x/ffmpeg ENOENT"), /did not start/); assert.match(f("ENOSPC: no space left on device"), /disk/); assert.doesNotMatch(f("ffmpeg failed: [abc @ 0x1] strange thing"), /0x1/); assert.match(whyFailed([]), /did not write down/);
});
