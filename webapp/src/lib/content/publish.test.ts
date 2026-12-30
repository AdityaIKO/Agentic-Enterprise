import "./test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { graph, proof, metaConfig, clearMetaCache, MetaError, type Transport } from "../meta/graph";
import { checkMeta, plain, NEEDED } from "../meta/setup";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { fetchTransport } from "../meta/graph";
import { isThere, linkState, lookFor, publishTo } from "./publish";
import { shareUrl, checkShare } from "./share";
import { dirs, ensureDirs, rel } from "./media";

const cfg = { token: "TOKEN", secret: "SECRET", pageId: "PAGE1", version: "v25.0" };
/** A fake Meta: records each call and answers from a script keyed by method and path. */
function fake(answers: Record<string, unknown | ((q: URLSearchParams) => unknown)>) {
  const calls: { method: string; path: string; q: URLSearchParams; headers?: Record<string, string> }[] = [];
  const t: Transport = async (url, init) => {
    const u = new URL(url), q = init.method === "GET" ? u.searchParams : new URLSearchParams(init.body instanceof FormData ? [...init.body].filter((x): x is [string, string] => typeof x[1] === "string") : typeof init.body === "string" ? init.body : "");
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

const LOCAL = { data: Buffer.from("the file itself"), name: "krakacoal.mp4", type: "video/mp4" }, ACCESS = { "GET PAGE1": { access_token: "PT", instagram_business_account: { id: "IG1" } } }, never = () => { throw new Error("the link is not needed"); };
/** A pretend Meta that also takes files. say: answer per "METHOD path"; a [status, json] answers with an error. */
function meta(say: Record<string, unknown | ((x: { q: URLSearchParams; file?: string; headers?: Record<string, string> }) => unknown)>) {
  const log: string[] = [], t: Transport = async (url, init) => {
    const u = new URL(url), f = init.body instanceof FormData ? init.body : undefined, src = f?.get("source"), file = src instanceof Blob ? await src.text() : init.body instanceof Uint8Array ? Buffer.from(init.body).toString() : undefined, q = f ? new URLSearchParams([...f].filter((x): x is [string, string] => typeof x[1] === "string")) : init.method === "GET" ? u.searchParams : new URLSearchParams(typeof init.body === "string" ? init.body : "");
    const key = `${init.method} ${u.host.startsWith("rupload") ? "UP" : u.pathname.replace("/v25.0/", "")}${q.get("method") === "delete" ? " delete" : ""}`; log.push(`${key}${file ? " +file" : ""}`); let a = ({ ...ACCESS, ...say } as Record<string, unknown>)[key]; if (typeof a === "function") a = (a as (x: object) => unknown)({ q, file, headers: init.headers });
    if (a === undefined) return { status: 400, json: { error: { message: `unexpected ${key}`, code: 100 } } }; return Array.isArray(a) ? { status: a[0] as number, json: a[1] } : { status: 200, json: a };
  }; return { t, log };
}
const go = (m: ReturnType<typeof meta>, p: Parameters<typeof publishTo>[1], link: Parameters<typeof publishTo>[2], more = {}) => { clearMetaCache(); return publishTo(cfg, p, link, "Hello", { local: LOCAL, transport: m.t, wait: async () => undefined, ...more }); };
const NOFILE = [400, { error: { message: "Only photo or video can be accepted as media type.", code: 9004, error_subcode: 2207052 } }];

test("videos go to Instagram and Facebook straight from this computer; our web address is only the second way", async () => {
  const up = (x: { file?: string; headers?: Record<string, string> }) => { assert.equal(x.file, "the file itself"); assert.equal(x.headers!.offset, "0"); assert.equal(x.headers!.file_size, "15"); assert.equal(x.headers!.Authorization, "OAuth PT"); return { success: true }; };
  const ig = { "POST IG1/media": (x: { q: URLSearchParams }) => { if (x.q.get("video_url")) return { id: "C2" }; assert.equal(x.q.get("upload_type"), "resumable"); assert.equal(x.q.get("media_type"), "REELS"); assert.equal(x.q.get("caption"), "Hello"); return { id: "C1", uri: "https://rupload.facebook.com/ig-api-upload/v25.0/C1" }; }, "POST UP": up, "GET C1": { status_code: "FINISHED" }, "GET C2": { status_code: "FINISHED" }, "POST IG1/media_publish": (x: { q: URLSearchParams }) => ({ id: `M-${x.q.get("creation_id")}` }), "GET M-C1": { permalink: "https://i/1" }, "GET M-C2": {} };
  let m = meta(ig); assert.deepEqual(await go(m, "ig-reel", never), { id: "M-C1", url: "https://i/1" }); assert.equal(m.log.filter((x) => x.includes("+file")).length, 1);
  for (const no of [{ "POST UP": [400, { debug_info: { message: "ProcessingFailedError" } }] }, { "GET C1": { status_code: "ERROR", status: "Error: Media upload has failed with error code 2207077" } }, { "POST UP": () => { throw new TypeError("fetch failed"); } }]) { m = meta({ ...ig, ...no }); assert.equal((await go(m, "ig-reel", "https://ops/x.mp4")).id, "M-C2", "the link is tried when the direct way is refused"); }
  m = meta({ ...ig, "GET C1": { status_code: "ERROR", status: "error code 2207077" }, "GET C2": { status_code: "ERROR", status: "error code 2207077" } }); await assert.rejects(go(m, "ig-reel", "https://ops/x.mp4"), /2207077/); assert.ok(!m.log.includes("POST IG1/media_publish"));
  m = meta({ ...ig, "POST IG1/media": [400, { error: { message: "Application request limit reached", code: 4 } }] }); await assert.rejects(go(m, "ig-reel", never), /limit reached/); assert.equal(m.log.filter((x) => x === "POST IG1/media").length, 1, "no second way when Meta says stop");
  const fb = { "POST PAGE1/video_reels": (x: { q: URLSearchParams }) => (x.q.get("upload_phase") === "start" ? { video_id: "V1", upload_url: "https://rupload.facebook.com/video-upload/v25.0/V1" } : { success: true, post_id: "P1" }), "POST UP": up };
  assert.equal((await go(meta(fb), "fb-reel", never)).id, "P1"); m = meta({ ...fb, "POST UP": (x: { file?: string; headers?: Record<string, string> }) => (x.file ? [500, {}] : (assert.equal(x.headers!.file_url, "https://ops/x.mp4"), { success: true })) }); assert.equal((await go(m, "fb-reel", "https://ops/x.mp4")).id, "P1"); assert.equal(m.log.filter((x) => x.startsWith("POST UP")).length, 2);
});

test("pictures: Facebook takes the file itself; Instagram takes our link, and when it cannot open it, the Page's own unpublished copy, which is removed again", async () => {
  let m = meta({ "POST PAGE1/photos": (x: { q: URLSearchParams; file?: string }) => { assert.equal(x.file, "the file itself"); assert.equal(x.q.get("message"), "Hello"); return { id: "1", post_id: "PAGE1_1" }; } }); assert.equal((await go(m, "fb-feed", never)).id, "PAGE1_1");
  m = meta({ "POST PAGE1/photos": (x: { q: URLSearchParams; file?: string }) => (x.file ? [400, { error: { message: "Missing or invalid image file", code: 324 } }] : { id: "2", post_id: x.q.get("url") }) }); assert.equal((await go(m, "fb-feed", "https://ops/x.jpg")).id, "https://ops/x.jpg");
  m = meta({ "POST PAGE1/photos": () => { throw new TypeError("connection broke"); } }); await assert.rejects(go(m, "fb-feed", "https://ops/x.jpg"), /connection broke/); assert.equal(m.log.filter((x) => x.startsWith("POST PAGE1/photos")).length, 1, "it may be there already: never sent twice");
  const ig = { "POST IG1/media": (x: { q: URLSearchParams }) => (x.q.get("image_url") === "https://ops/x.jpg" ? NOFILE : { id: `C-${x.q.get("image_url")!.split("/").pop()}` }), "GET C-big": { status_code: "FINISHED" }, "POST IG1/media_publish": { id: "M1" }, "GET M1": {}, "POST PAGE1/photos": (x: { q: URLSearchParams; file?: string }) => (assert.equal(x.q.get("published"), "false"), assert.ok(x.file), { id: "PH" }), "GET PH": { images: [{ source: "https://fb/small", width: 320 }, { source: "https://fb/big", width: 1080 }] }, "POST PH delete": { success: true } };
  m = meta(ig); assert.equal((await go(m, "ig-feed", "https://ops/x.jpg")).id, "M1"); assert.ok(m.log.indexOf("POST PH delete") > m.log.indexOf("GET C-big") && m.log.indexOf("POST PH delete") < m.log.indexOf("POST IG1/media_publish"));
  m = meta({ ...ig, "POST IG1/media": NOFILE }); await assert.rejects(go(m, "ig-feed", "https://ops/x.jpg"), (e: MetaError) => e.code === 9004); assert.ok(m.log.includes("POST PH delete"), "the copy goes also then"); m = meta({ ...ig, "POST IG1/media": { id: "C-big" } }); await go(m, "ig-feed", "https://ops/x.jpg"); assert.ok(!m.log.some((x) => x.includes("photos")), "no copy when our link works");
});

test("what really goes over the line: the file arrives byte for byte, with its fields; and what our own link answers is said in plain words", async () => {
  const got: { type: string; body: Buffer }[] = [], srv = http.createServer((q, s) => { const c: Buffer[] = []; q.on("data", (d) => c.push(d)); q.on("end", () => { got.push({ type: q.headers["content-type"] ?? "", body: Buffer.concat(c) }); s.setHeader("content-type", "application/json"); s.end("{\"id\":\"1\"}"); }); }); await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok)); const at = `http://127.0.0.1:${(srv.address() as AddressInfo).port}/`, data = Buffer.from(Array.from({ length: 70000 }, (_, i) => i % 256));
  try {
    await fetchTransport(at, { method: "POST", body: new Uint8Array(data), headers: { "content-type": "application/octet-stream" } }); assert.ok(got[0].body.equals(data));
    await graph(cfg, "POST", "PAGE1/photos", { message: "Größe, عربي" }, { transport: (_u, i) => fetchTransport(at, i), file: { data, name: "k.jpg", type: "image/jpeg" } }); assert.match(got[1].type, /^multipart\/form-data; boundary=/); assert.ok(got[1].body.includes(data)); const head = got[1].body.toString("utf8"); for (const x of ['name="source"; filename="k.jpg"', "Content-Type: image/jpeg", "Größe, عربي", 'name="appsecret_proof"']) assert.ok(head.includes(x), x);
  } finally { srv.close(); }
  ensureDirs(); const f = path.join(dirs.renders, "link.jpg"); fs.writeFileSync(f, "x"); const was = process.env.PUBLIC_BASE_URL; process.env.PUBLIC_BASE_URL = "https://ops.example.com"; const say = (status: number, type: string) => linkState(rel(f), (async () => new Response(null, { status, headers: { "content-type": type } })) as never);
  try { assert.match(await say(200, "image/jpeg"), /ops\.example\.com works from this Mac/); assert.match(await say(530, "text/html; charset=UTF-8"), /answered 530 \(text\/html\) instead of the file: the tunnel to this Mac was not connected/); assert.match(await say(403, "text/html"), /Cloudflare stopped the visitor/); assert.match(await linkState(rel(f), (async () => { throw new Error("x"); }) as never), /did not answer/); } finally { if (was === undefined) delete process.env.PUBLIC_BASE_URL; else process.env.PUBLIC_BASE_URL = was; }
});

test("is it really there? asked per place, a story known by its container and never taken for another one", async () => {
  const now = new Date().toISOString(), ask = (p: Parameters<typeof isThere>[1], o: { id: string; url?: string }, say: Record<string, unknown>) => { clearMetaCache(); return isThere(cfg, p, o, meta(say).t); }, gone = [400, { error: { message: "Object does not exist", code: 100, error_subcode: 33 } }];
  assert.equal(await ask("ig-story-video", { id: "S1" }, { "GET IG1/stories": { data: [{ id: "S1" }] } }), "yes"); assert.equal(await ask("ig-story-video", { id: "S1" }, { "GET IG1/stories": { data: [{ id: "S0" }] } }), "no"); assert.equal(await ask("ig-reel", { id: "M" }, { "GET M": { id: "M", permalink: "x" } }), "yes"); assert.equal(await ask("ig-feed", { id: "M" }, { "GET M": gone }), "no"); assert.equal(await ask("ig-feed", { id: "M" }, { "GET M": [400, { error: { message: "limit", code: 4 } }] }), "unknown");
  assert.equal(await ask("fb-feed", { id: "P" }, { "GET P": { id: "P", is_published: false } }), "no"); for (const [st, r] of [["ready", "yes"], ["processing", "wait"], ["error", "no"]]) assert.equal(await ask("fb-reel", { id: "PO", url: "https://www.facebook.com/reel/77" }, { "GET 77": { status: { video_status: st } } }), r); assert.equal(await ask("fb-story-video", { id: "P" }, { "GET PAGE1/stories": { data: [] } }), "unknown");
  const look = (p: Parameters<typeof lookFor>[1], o: Partial<Parameters<typeof lookFor>[2]>, say: Record<string, unknown>) => { clearMetaCache(); return lookFor(cfg, p, { caption: "Hi  there", since: Date.now() - 1000, ...o }, meta(say).t); }, other = { data: [{ id: "OTHER", media_type: "VIDEO", timestamp: now, permalink: "o" }] };
  assert.equal(await look("ig-story-video", { container: "C" }, { "GET IG1/stories": other, "GET C": { status_code: "FINISHED" } }), "not", "another story of the last hour is not this one"); assert.deepEqual(await look("ig-story-video", { container: "C" }, { "GET IG1/stories": other, "GET C": { status_code: "PUBLISHED" } }), { id: "OTHER", url: "o" }); assert.deepEqual(await look("ig-story-video", { container: "C", known: ["OTHER"] }, { "GET IG1/stories": other, "GET C": { status_code: "PUBLISHED" } }), { id: "C" });
  assert.deepEqual(await look("fb-feed", { container: "feed" }, { "GET PAGE1/feed": { data: [{ id: "F", message: "Hi there", created_time: now, permalink_url: "l" }] } }), { id: "F", url: "l" }); assert.equal(await look("fb-feed", { known: ["F"] }, { "GET PAGE1/feed": { data: [{ id: "F", message: "Hi there", created_time: now }] } }), "not"); assert.equal(await look("fb-reel", { container: "77" }, { "GET 77": { status: { video_status: "upload_complete", publishing_phase: { status: "not_started" } } } }), "not"); assert.equal(await look("fb-story", {}, {}), "unknown");
});
