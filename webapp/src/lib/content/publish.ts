/** Posting an approved render: Facebook and Instagram here, YouTube and LinkedIn in social.ts. Runs only for platforms the owner switched to "posts by itself"
 *  on the Schedule tab, only for an edit the owner approved (one by one, or with the standing OK of the autopilot), and only at the posting time.
 *  Otherwise the ready-to-post package goes to the owner. */
import type { PlatformId } from "../agents/content";
import fs from "node:fs";
import { fetchTransport, graph, metaConfig, pageAccess, MetaError, type LocalFile, type MetaConfig, type Transport } from "../meta/graph";
import { NET, type Connected } from "./channels";
import { mediaPath } from "./media";
import { netCode } from "../reach";
import { shareUrl } from "./share";
import { postLinkedIn, postYouTube, PostError } from "./social";

export const isMetaPlatform = (p: PlatformId) => NET[p] === "meta";
/** How each post of a day leaves: by itself, by itself as soon as the owner connects it or turns it on, or by the owner's hand (no way to post there). */
export type WayOut = "auto" | "could" | "hand";
export const wayOut = (p: PlatformId, o: { autoPost?: PlatformId[]; ready: Connected; test?: boolean }): WayOut => { const n = NET[p]; return !n ? "hand" : o.ready[n] && !o.test && o.autoPost?.includes(p) ? "auto" : "could"; };
/** Why an edit ended without posts, for somebody who does not read error messages. */
export function whyFailed(log: { text: string }[]): string {
  const t = [...log].reverse().find((l) => l.text.startsWith("Failed: "))?.text.slice(8) ?? "";
  if (/\bspawn\b/i.test(t)) return "The video tool did not start. Run npm run doctor in the webapp folder.";
  if (/no such file|ENOENT/i.test(t)) return "KCMAS could not open one of its files.";
  if (/no platforms/i.test(t)) return "No platform is chosen. Turn one on under Schedule.";
  if (/no space|ENOSPC/i.test(t)) return "The disk of this computer is full.";
  if (/took too long|ETIMEDOUT|timeout/i.test(t)) return "It took too long. Close other heavy programs, or use fewer or shorter clips.";
  return t ? `What went wrong: ${t.replace(/\[[^\]]*\]\s*/g, "").slice(0, 160)}` : "KCMAS did not write down why.";
}
export interface Posted { id: string; url?: string }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Too many posts or requests, or a key that no longer works: another way for the file does not help. */
const stop = (e: unknown) => !(e instanceof MetaError) || !e.status && !e.code && !/could not process the file/.test(e.message) || (e.status ?? 0) >= 500 || e.status === 429 || [1, 2, 4, 17, 32, 102, 190, 341, 613].includes(e.code ?? 0) || e.subcode === 2207051;
/** Meta got no usable file. Nothing is published then, so it may be tried again. */
const noFile = (e: unknown) => { const x = e as MetaError; return [324, 9004].includes(x?.code ?? 0) || [2069019, 2207001, 2207003, 2207032, 2207052, 2207053, 2207077].includes(x?.subcode ?? 0) || /\b2207(?:001|003|032|052|053|077)\b|could not fetch|did not take the file/i.test(x?.message ?? ""); };

/** Posts one file with its caption. The file goes to Meta straight from this computer (local); when Meta refuses that, Meta fetches it from our own signed link
 *  (link). Instagram takes pictures only from a link: ours, or, when it cannot open ours, one of the Page's own unpublished copy. Throws MetaError with Meta's own
 *  message when Meta refuses. */
export async function publishTo(cfg: MetaConfig, platform: PlatformId, link: string | (() => string), caption: string, o: { local?: LocalFile; transport?: Transport; wait?: (ms: number) => Promise<unknown>; pollMs?: number; maxPolls?: number; last?: () => void } = {}): Promise<Posted> {      // last: called right before the call that publishes
  const { pageToken, igId } = await pageAccess(cfg, o.transport), call = <T>(m: "GET" | "POST", p: string, q: Record<string, string | number | boolean | undefined> = {}) => graph<T>(cfg, m, p, q, { token: pageToken, transport: o.transport });
  const wait = o.wait ?? sleep, page = cfg.pageId!, url = () => (typeof link === "function" ? link() : link), local = o.local, photo = (q: Record<string, string | boolean>) => graph<{ id: string; post_id?: string }>(cfg, "POST", `${page}/photos`, q, { token: pageToken, transport: o.transport, file: local });
  /** The first way that works. A refusal moves on to the next way, anything else ends it. */
  const first = async <T>(ways: (() => Promise<T>)[]): Promise<T> => { const no: unknown[] = []; for (const w of ways) { try { return await w(); } catch (e) { if (stop(e)) throw e; no.push(e); } } throw no.find(noFile) ?? no[0]; };
  if (platform.startsWith("ig-")) {
    if (!igId) throw new MetaError("No Instagram business account is linked to the Page. Link it in Meta Business Suite, Settings, Linked accounts.");
    const video = platform === "ig-reel" || platform === "ig-story-video", story = platform === "ig-story" || platform === "ig-story-video";
    const about = { media_type: story ? "STORIES" : video ? "REELS" : undefined, caption: story ? undefined : caption, share_to_feed: platform === "ig-reel" ? true : undefined }, from = (at: string) => call<{ id: string }>("POST", `${igId}/media`, { [video ? "video_url" : "image_url"]: at, ...about });
    // Instagram takes the file in and processes it first; videos take a while
    const ready = async (c: { id: string }) => { for (let i = 0; i < (o.maxPolls ?? 20); i++) {
      const st = await call<{ status_code?: string; status?: string }>("GET", c.id, { fields: "status_code,status" });
      if (st.status_code === "FINISHED") break;
      if (st.status_code === "ERROR" || st.status_code === "EXPIRED") throw new MetaError(`Instagram could not process the file: ${st.status ?? st.status_code}`);
      if (i === (o.maxPolls ?? 20) - 1) throw new MetaError("Instagram is still processing the file after 8 minutes; nothing was posted. Try again later.");
      await wait(o.pollMs ?? Math.min(30_000, 5000 * (i + 1)));                                        // every question counts against the app's limit at Meta
    } return c; };
    const sent = async () => { const c = await call<{ id: string; uri?: string }>("POST", `${igId}/media`, { upload_type: "resumable", ...about }); await handOver(o.transport, c.uri ?? `https://rupload.facebook.com/ig-api-upload/${cfg.version}/${c.id}`, pageToken, local!.data, "Instagram"); return ready(c); };
    const viaPage = async () => { const ph = await photo({ published: false }), at = (await call<{ images?: { source: string; width?: number }[] }>("GET", ph.id, { fields: "images" })).images?.sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0]?.source; try { if (!at) throw new MetaError("Facebook gave no link to the picture: could not fetch", 9004, 400); return await ready(await from(at)); } finally { await call("POST", ph.id, { method: "delete" }).catch(() => undefined); } };      // only the copy made a moment ago is removed again
    const c = await first(!local ? [async () => ready(await from(url()))] : video ? [sent, async () => ready(await from(url()))] : [async () => ready(await from(url())), viaPage]);
    o.last?.(); const began = Date.now(); let pub: { id: string };
    try { pub = await call<{ id: string }>("POST", `${igId}/media_publish`, { creation_id: c.id }); }
    catch (e) { await wait(5000); const seen = await lookFor(cfg, platform, { container: c.id, caption, since: began }, o.transport); if (typeof seen === "object") return seen; throw Object.assign(e as Error, { look: c.id }); }   // Instagram can publish and still answer with an error
    const link = await call<{ permalink?: string }>("GET", pub.id, { fields: "permalink" }).catch(() => ({ permalink: undefined }));
    return { id: pub.id, url: link.permalink };
  }
  const byLink = (q: Record<string, string | boolean>) => call<{ id: string; post_id?: string }>("POST", `${page}/photos`, { url: url(), ...q }), picture = (q: Record<string, string | boolean>) => first(local ? [() => photo(q), () => byLink(q)] : [() => byLink(q)]);
  if (platform === "fb-feed") { o.last?.(); const r = await picture({ message: caption }).catch((e) => { throw e instanceof MetaError ? e : Object.assign(e as Error, { look: "feed" }); }); return { id: r.post_id ?? r.id, url: `https://www.facebook.com/${r.post_id ?? r.id}` }; }
  if (platform === "fb-story") {
    const ph = await picture({ published: false });
    o.last?.(); const r = await call<{ post_id?: string; success?: boolean }>("POST", `${page}/photo_stories`, { photo_id: ph.id }); return { id: r.post_id ?? ph.id };
  }
  const video = (kind: "video_stories" | "video_reels") => { const begin = () => call<{ video_id: string; upload_url: string }>("POST", `${page}/${kind}`, { upload_phase: "start" }); return first([...(local ? [async () => { const st = await begin(); await handOver(o.transport, st.upload_url, pageToken, local.data, "Facebook"); return st; }] : []), async () => { const st = await begin(); await hosted(o.transport, st.upload_url, pageToken, url()); return st; }]); };
  if (platform === "fb-story-video") {
    const st = await video("video_stories");
    o.last?.(); const r = await call<{ post_id?: string; success?: boolean }>("POST", `${page}/video_stories`, { upload_phase: "finish", video_id: st.video_id }); return { id: r.post_id ?? st.video_id };
  }
  if (platform === "fb-reel") {
    const st = await video("video_reels");
    o.last?.(); const r = await call<{ post_id?: string; success?: boolean }>("POST", `${page}/video_reels`, { upload_phase: "finish", video_id: st.video_id, video_state: "PUBLISHED", description: caption }).catch((e) => { throw e instanceof MetaError ? e : Object.assign(e as Error, { look: st.video_id }); });
    return { id: r.post_id ?? st.video_id, url: `https://www.facebook.com/reel/${st.video_id}` };
  }
  throw new MetaError(`${platform} cannot be posted automatically`);
}
/** Is a post on Instagram after all? "not" only when Instagram was asked and it is not there; "unknown" when it did not answer. */
export async function lookFor(cfg: MetaConfig, platform: PlatformId, o: { container?: string; caption: string; since: number; known?: string[] /* posts that belong to something else */ }, transport?: Transport): Promise<Posted | "not" | "unknown"> {
  interface Item { id: string; caption?: string; media_type?: string; media_product_type?: string; permalink?: string; timestamp?: string }
  try {
    const { pageToken, igId } = await pageAccess(cfg, transport), get = <T>(p: string, q: Record<string, string | number>) => graph<T>(cfg, "GET", p, q, { token: pageToken, transport }), mine = (id: string) => !o.known?.includes(id);
    if (platform === "fb-feed") { const same = (t?: string) => (t ?? "").replace(/\s+/g, " ").trim().slice(0, 80), it = ((await get<{ data?: { id: string; message?: string; created_time?: string; permalink_url?: string }[] }>(`${cfg.pageId}/feed`, { fields: "id,message,created_time,permalink_url", limit: 15 })).data ?? []).find((m) => mine(m.id) && Date.parse(m.created_time ?? "") >= o.since - 60_000 && same(m.message) === same(o.caption)); return it ? { id: it.id, url: it.permalink_url } : "not"; }
    if (platform === "fb-reel" && o.container) { const v = await get<{ status?: { video_status?: string; publishing_phase?: { status?: string } } }>(o.container, { fields: "status" }), st = v.status; return st?.publishing_phase?.status === "complete" || st?.video_status === "ready" ? { id: o.container, url: `https://www.facebook.com/reel/${o.container}` } : st ? "not" : "unknown"; }
    if (!platform.startsWith("ig-")) return "unknown";
    const story = platform.startsWith("ig-story"), video = platform === "ig-reel" || platform === "ig-story-video";
    const list = (await get<{ data?: Item[] }>(`${igId}/${story ? "stories" : "media"}`, { fields: "id,caption,media_type,media_product_type,permalink,timestamp", limit: 25 })).data ?? [], same = (t?: string) => (t ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
    const it = list.find((m) => mine(m.id) && Date.parse(m.timestamp ?? "") >= o.since - 60_000 && (m.media_type === "VIDEO") === video && (story || same(m.caption) === same(o.caption)));
    // a story has no words to know it by: with a container, only Instagram's own answer about that container counts
    if (it && !(story && o.container)) return { id: it.id, url: it.permalink };
    if (!o.container) return "not"; const st = (await get<{ status_code?: string }>(o.container, { fields: "status_code" })).status_code; if (st === "PUBLISHED" && it) return { id: it.id, url: it.permalink }; return st === "PUBLISHED" ? { id: o.container } : st ? "not" : "unknown";
  } catch { return "unknown"; }
}
/** Is a post really on the account, some minutes after Meta said yes? "no" only when Meta was asked and it is not there. */
export async function isThere(cfg: MetaConfig, platform: PlatformId, o: Posted, transport?: Transport): Promise<"yes" | "no" | "wait" | "unknown"> {
  try {
    const { pageToken, igId } = await pageAccess(cfg, transport), get = <T>(p: string, q: Record<string, string | number>) => graph<T>(cfg, "GET", p, q, { token: pageToken, transport });
    if (platform === "ig-story" || platform === "ig-story-video") return ((await get<{ data?: { id: string }[] }>(`${igId}/stories`, { fields: "id", limit: 50 })).data ?? []).some((x) => x.id === o.id) ? "yes" : "no";
    if (platform === "fb-story" || platform === "fb-story-video") return ((await get<{ data?: { post_id?: string; media_id?: string }[] }>(`${cfg.pageId}/stories`, { fields: "post_id,media_id,status", limit: 50 })).data ?? []).some((x) => x.post_id === o.id || x.media_id === o.id) ? "yes" : "unknown";
    if (platform === "fb-reel") { const id = o.url?.match(/reel\/(\d+)/)?.[1] ?? o.id, st = (await get<{ status?: { video_status?: string } }>(id, { fields: "status" })).status?.video_status; return st === "ready" ? "yes" : st === "error" || st === "expired" || st === "upload_failed" ? "no" : st ? "wait" : "unknown"; }
    const x = await get<{ id?: string; is_published?: boolean }>(o.id, { fields: platform === "fb-feed" ? "id,is_published" : "id,permalink" }); return x.is_published === false ? "no" : x.id ? "yes" : "unknown";
  } catch (e) { const m = e as MetaError; return m instanceof MetaError && m.code === 100 && m.subcode === 33 ? "no" : "unknown"; }      // 100/33: Meta knows no such post
}
export const checkOut = async (p: { platform: PlatformId; id: string; url?: string }): Promise<"yes" | "no" | "wait" | "unknown"> => { const cfg = metaConfig(); return cfg && NET[p.platform] === "meta" ? isThere(cfg, p.platform, p) : "unknown"; };
export const lookOut = async (p: { platform: PlatformId; container?: string; caption: string; since: number; known?: string[] }): Promise<Posted | "not" | "unknown"> => { const cfg = metaConfig(); return cfg ? lookFor(cfg, p.platform, p) : "unknown"; };

/** Sends a whole video to Meta's upload address in one go. */
async function handOver(t: Transport | undefined, to: string, token: string, data: Buffer, who: string) {
  if (!/^https:\/\/rupload\.facebook\.com\//.test(to)) throw new MetaError(`${who} did not take the file (unknown upload address)`, undefined, 400);
  const no = (why: string) => new MetaError(`${who} did not take the file (${why.slice(0, 160)})`, undefined, 400);          // nothing is published yet: the next way may be tried
  const r = await (t ?? fetchTransport)(to, { method: "POST", headers: { Authorization: `OAuth ${token}`, offset: "0", file_size: String(data.length), "content-type": "application/octet-stream" }, body: new Uint8Array(data), timeoutMs: 10 * 60_000 }).catch((e) => { throw no(`the upload broke off: ${(e as Error).message}`); }), j = (r.json ?? {}) as { success?: boolean; error?: { message?: string }; debug_info?: { message?: string } };
  if (r.status >= 400 || j.success === false || j.error || j.debug_info?.message) throw no(j.error?.message ?? j.debug_info?.message ?? `HTTP ${r.status}`);
}
/** Facebook fetches a video from a link of ours. */
async function hosted(t: Transport | undefined, to: string, token: string, fileUrl: string) {
  const r = await (t ?? fetchTransport)(to, { method: "POST", headers: { Authorization: `OAuth ${token}`, file_url: fileUrl } });
  if (r.status >= 400) throw new MetaError(`Facebook could not fetch the video (HTTP ${r.status})`, undefined, r.status);
}

/** Sends one finished file to its channel. A failure says whether it may be tried again: only while nothing can have been published yet. */
export async function sendOut(p: { platform: PlatformId; file: string; caption: string; long?: string }): Promise<Posted> {
  const n = NET[p.platform];
  if (n === "youtube") return postYouTube(mediaPath(p.file), { title: p.caption, description: p.long ?? p.caption });
  if (n === "linkedin") return postLinkedIn(mediaPath(p.file), p.caption);
  if (n !== "meta") throw new PostError(`${p.platform} cannot be posted automatically`);
  const cfg = metaConfig(); if (!cfg) throw new PostError("Facebook and Instagram are not connected (npm run meta:setup)"); let last = false;
  // first a small question: when even that gets no answer, nothing is sent and nothing can be out
  const away = (e: unknown) => { const code = netCode(e); return code ? new PostError(`This internet connection does not reach Facebook and Instagram now (${code}).`, true, 10, undefined, true) : null; };
  await graph(cfg, "GET", cfg.pageId ?? "me", { fields: "id" }).catch((e) => { const x = e instanceof MetaError ? null : away(e); if (x) throw x; });
  const abs = mediaPath(p.file), ext = p.file.split(".").pop()!.toLowerCase(), local = { data: fs.readFileSync(abs), name: `krakacoal.${ext}`, type: ext === "mp4" ? "video/mp4" : ext === "png" ? "image/png" : "image/jpeg" };
  try { return await publishTo(cfg, p.platform, () => shareUrl(p.file), p.caption, { local, last: () => { last = true; } }); }
  catch (e) { const m = e as MetaError, passing = !(e instanceof MetaError) || !m.status || m.status >= 500 || m.status === 429 || [1, 2, 4, 17, 32, 341].includes(m.code ?? 0); const look = (e as { look?: string }).look, busy = [4, 17, 32, 613].includes(m.code ?? 0) || m.status === 429 || m.subcode === 2207051;
    if (!(e instanceof MetaError) && !look && !last) { const x = away(e); if (x) throw x; }
    if (!busy && !look && noFile(m)) throw new PostError(`${p.platform.startsWith("ig-") ? "Instagram" : "Facebook"} did not get the file ("${m.message}"). ${await linkState(p.file)}`, true);
    throw new PostError(busy ? `${p.platform.startsWith("ig-") ? "Instagram" : "Facebook"} stopped it for now: too many posts or requests in a short time ("${m.message}")` : m.message, !!look || (!last && passing), busy ? 30 : undefined, look); }
}

/** What the outside world gets from our link to this file, in one sentence: the answer shows whether the tunnel, Cloudflare or Meta is the problem. */
export async function linkState(file: string, get: typeof fetch = fetch): Promise<string> {
  let u: string; try { u = shareUrl(file, 300); } catch { return "There is no web address for the files (PUBLIC_BASE_URL)."; } const host = new URL(u).host;
  try { const r = await get(u, { redirect: "manual", headers: { "user-agent": "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)" }, signal: AbortSignal.timeout(15_000) }), type = r.headers.get("content-type") ?? "nothing"; void r.body?.cancel().catch(() => undefined);
    return r.status === 200 && /^(image|video)\//.test(type) ? `The link on ${host} works from this Mac.` : `${host} answered ${r.status} (${type.split(";")[0]}) instead of the file${r.status >= 520 || r.status === 502 ? ": the tunnel to this Mac was not connected" : r.status === 403 || r.status === 503 ? ": Cloudflare stopped the visitor" : ""}.`; }
  catch { return `${host} did not answer from this Mac.`; }
}

/** Reach and interactions of one Instagram post or reel, with the Page token. Needs the instagram_manage_insights permission on the token;
 *  without it Meta says so and the studio keeps learning from the owner's decisions only. */
export async function readInsights(cfg: MetaConfig, mediaId: string, o: { transport?: Transport } = {}): Promise<{ reach?: number; interactions?: number }> {
  const { pageToken } = await pageAccess(cfg, o.transport);
  const j = await graph<{ data?: { name: string; values?: { value: number }[]; total_value?: { value: number } }[] }>(cfg, "GET", `${mediaId}/insights`, { metric: "reach,total_interactions" }, { token: pageToken, transport: o.transport });
  const v = (n: string) => { const m = j.data?.find((x) => x.name === n); const x = m?.total_value?.value ?? m?.values?.[0]?.value; return typeof x === "number" ? x : undefined; };
  return { reach: v("reach"), interactions: v("total_interactions") };
}
