/** Posting an approved render: Facebook and Instagram here, YouTube and LinkedIn in social.ts. Runs only for platforms the owner switched to "posts by itself"
 *  on the Schedule tab, only for an edit the owner approved (one by one, or with the standing OK of the autopilot), and only at the posting time.
 *  Otherwise the ready-to-post package goes to the owner. */
import type { PlatformId } from "../agents/content";
import { graph, metaConfig, pageAccess, MetaError, type MetaConfig, type Transport } from "../meta/graph";
import { NET, type Connected } from "./channels";
import { mediaPath } from "./media";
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

/** Posts one file (reachable at fileUrl) with its caption. Throws MetaError with Meta's own message when Meta refuses. */
export async function publishTo(cfg: MetaConfig, platform: PlatformId, fileUrl: string, caption: string, o: { transport?: Transport; wait?: (ms: number) => Promise<unknown>; pollMs?: number; maxPolls?: number; last?: () => void } = {}): Promise<Posted> {      // last: called right before the call that publishes
  const { pageToken, igId } = await pageAccess(cfg, o.transport), call = <T>(m: "GET" | "POST", p: string, q: Record<string, string | number | boolean | undefined> = {}) => graph<T>(cfg, m, p, q, { token: pageToken, transport: o.transport });
  const wait = o.wait ?? sleep, page = cfg.pageId!;
  if (platform.startsWith("ig-")) {
    if (!igId) throw new MetaError("No Instagram business account is linked to the Page. Link it in Meta Business Suite, Settings, Linked accounts.");
    const video = platform === "ig-reel" || platform === "ig-story-video", story = platform === "ig-story" || platform === "ig-story-video";
    const c = await call<{ id: string }>("POST", `${igId}/media`, { [video ? "video_url" : "image_url"]: fileUrl, media_type: story ? "STORIES" : video ? "REELS" : undefined, caption: story ? undefined : caption, share_to_feed: platform === "ig-reel" ? true : undefined });
    // Instagram fetches and processes the file first; videos take a while
    for (let i = 0; i < (o.maxPolls ?? 20); i++) {
      const st = await call<{ status_code?: string; status?: string }>("GET", c.id, { fields: "status_code,status" });
      if (st.status_code === "FINISHED") break;
      if (st.status_code === "ERROR" || st.status_code === "EXPIRED") throw new MetaError(`Instagram could not process the file: ${st.status ?? st.status_code}`);
      if (i === (o.maxPolls ?? 20) - 1) throw new MetaError("Instagram is still processing the file after 8 minutes; nothing was posted. Try again later.");
      await wait(o.pollMs ?? Math.min(30_000, 5000 * (i + 1)));                                        // every question counts against the app's limit at Meta
    }
    o.last?.(); const began = Date.now(); let pub: { id: string };
    try { pub = await call<{ id: string }>("POST", `${igId}/media_publish`, { creation_id: c.id }); }
    catch (e) { await wait(5000); const seen = await lookFor(cfg, platform, { container: c.id, caption, since: began }, o.transport); if (typeof seen === "object") return seen; throw Object.assign(e as Error, { look: c.id }); }   // Instagram can publish and still answer with an error
    const link = await call<{ permalink?: string }>("GET", pub.id, { fields: "permalink" }).catch(() => ({ permalink: undefined }));
    return { id: pub.id, url: link.permalink };
  }
  if (platform === "fb-feed") { o.last?.(); const r = await call<{ id: string; post_id?: string }>("POST", `${page}/photos`, { url: fileUrl, message: caption }); return { id: r.post_id ?? r.id, url: `https://www.facebook.com/${r.post_id ?? r.id}` }; }
  if (platform === "fb-story") {
    const ph = await call<{ id: string }>("POST", `${page}/photos`, { url: fileUrl, published: false });
    o.last?.(); const r = await call<{ post_id?: string; success?: boolean }>("POST", `${page}/photo_stories`, { photo_id: ph.id }); return { id: r.post_id ?? ph.id };
  }
  if (platform === "fb-story-video") {
    const st = await call<{ video_id: string; upload_url: string }>("POST", `${page}/video_stories`, { upload_phase: "start" });
    await hosted(o.transport, st.upload_url, pageToken, fileUrl);
    o.last?.(); const r = await call<{ post_id?: string; success?: boolean }>("POST", `${page}/video_stories`, { upload_phase: "finish", video_id: st.video_id }); return { id: r.post_id ?? st.video_id };
  }
  if (platform === "fb-reel") {
    const st = await call<{ video_id: string; upload_url: string }>("POST", `${page}/video_reels`, { upload_phase: "start" }); await hosted(o.transport, st.upload_url, pageToken, fileUrl);
    o.last?.(); const r = await call<{ post_id?: string; success?: boolean }>("POST", `${page}/video_reels`, { upload_phase: "finish", video_id: st.video_id, video_state: "PUBLISHED", description: caption });
    return { id: r.post_id ?? st.video_id, url: `https://www.facebook.com/reel/${st.video_id}` };
  }
  throw new MetaError(`${platform} cannot be posted automatically`);
}
/** Is a post on Instagram after all? "not" only when Instagram was asked and it is not there; "unknown" when it did not answer. */
export async function lookFor(cfg: MetaConfig, platform: PlatformId, o: { container?: string; caption: string; since: number }, transport?: Transport): Promise<Posted | "not" | "unknown"> {
  interface Item { id: string; caption?: string; media_type?: string; media_product_type?: string; permalink?: string; timestamp?: string }
  try {
    const { pageToken, igId } = await pageAccess(cfg, transport), get = <T>(p: string, q: Record<string, string | number>) => graph<T>(cfg, "GET", p, q, { token: pageToken, transport }), story = platform.startsWith("ig-story"), video = platform === "ig-reel" || platform === "ig-story-video";
    const list = (await get<{ data?: Item[] }>(`${igId}/${story ? "stories" : "media"}`, { fields: "id,caption,media_type,media_product_type,permalink,timestamp", limit: 25 })).data ?? [], same = (t?: string) => (t ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
    const it = list.find((m) => Date.parse(m.timestamp ?? "") >= o.since - 60_000 && (m.media_type === "VIDEO") === video && (story || same(m.caption) === same(o.caption))); if (it) return { id: it.id, url: it.permalink };
    if (!o.container) return "not"; const st = (await get<{ status_code?: string }>(o.container, { fields: "status_code" })).status_code; return st === "PUBLISHED" ? { id: o.container } : st ? "not" : "unknown";
  } catch { return "unknown"; }
}
export const lookOut = async (p: { platform: PlatformId; container?: string; caption: string; since: number }): Promise<Posted | "not" | "unknown"> => { const cfg = metaConfig(); return cfg ? lookFor(cfg, p.platform, p) : "unknown"; };

/** Facebook fetches a video from a link of ours. */
async function hosted(t: Transport | undefined, to: string, token: string, fileUrl: string) {
  const send: Transport = t ?? (async (url, init) => { const r = await fetch(url, init); return { status: r.status, json: await r.json().catch(() => null) }; }), r = await send(to, { method: "POST", headers: { Authorization: `OAuth ${token}`, file_url: fileUrl } });
  if (r.status >= 400) throw new MetaError(`Facebook could not fetch the video (HTTP ${r.status})`, undefined, r.status);
}

/** Sends one finished file to its channel. A failure says whether it may be tried again: only while nothing can have been published yet. */
export async function sendOut(p: { platform: PlatformId; file: string; caption: string; long?: string }): Promise<Posted> {
  const n = NET[p.platform];
  if (n === "youtube") return postYouTube(mediaPath(p.file), { title: p.caption, description: p.long ?? p.caption });
  if (n === "linkedin") return postLinkedIn(mediaPath(p.file), p.caption);
  if (n !== "meta") throw new PostError(`${p.platform} cannot be posted automatically`);
  const cfg = metaConfig(); if (!cfg) throw new PostError("Facebook and Instagram are not connected (npm run meta:setup)"); let last = false;
  try { return await publishTo(cfg, p.platform, shareUrl(p.file), p.caption, { last: () => { last = true; } }); }
  catch (e) { const m = e as MetaError, passing = !(e instanceof MetaError) || !m.status || m.status >= 500 || m.status === 429 || [1, 2, 4, 17, 32, 341].includes(m.code ?? 0); const look = (e as { look?: string }).look, busy = [4, 17, 32, 613].includes(m.code ?? 0) || m.status === 429 || m.subcode === 2207051;
    throw new PostError(busy ? `${p.platform.startsWith("ig-") ? "Instagram" : "Facebook"} stopped it for now: too many posts or requests in a short time ("${m.message}")` : m.message, !!look || (!last && passing), busy ? 30 : undefined, look); }
}

/** Reach and interactions of one Instagram post or reel, with the Page token. Needs the instagram_manage_insights permission on the token;
 *  without it Meta says so and the studio keeps learning from the owner's decisions only. */
export async function readInsights(cfg: MetaConfig, mediaId: string, o: { transport?: Transport } = {}): Promise<{ reach?: number; interactions?: number }> {
  const { pageToken } = await pageAccess(cfg, o.transport);
  const j = await graph<{ data?: { name: string; values?: { value: number }[]; total_value?: { value: number } }[] }>(cfg, "GET", `${mediaId}/insights`, { metric: "reach,total_interactions" }, { token: pageToken, transport: o.transport });
  const v = (n: string) => { const m = j.data?.find((x) => x.name === n); const x = m?.total_value?.value ?? m?.values?.[0]?.value; return typeof x === "number" ? x : undefined; };
  return { reach: v("reach"), interactions: v("total_interactions") };
}
