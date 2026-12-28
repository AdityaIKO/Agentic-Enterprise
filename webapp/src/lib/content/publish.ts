/** Posting an approved render to the owner's Facebook Page and Instagram account. Runs only for platforms the owner switched to "post by itself"
 *  on the Schedule tab, only after he approved that day's final edit, and only at the posting time. Otherwise the ready-to-post package goes to him as before. */
import type { PlatformId } from "../agents/content";
import { graph, pageAccess, MetaError, type MetaConfig, type Transport } from "../meta/graph";

export const META_PLATFORMS: PlatformId[] = ["ig-feed", "ig-reel", "ig-story", "ig-story-video", "fb-feed", "fb-story", "fb-story-video"];
export const isMetaPlatform = (p: PlatformId) => META_PLATFORMS.includes(p);
/** How each post of a day leaves: by itself after the OK, by itself as soon as the owner turns it on, or by the owner's hand (no way to post there yet). */
export type WayOut = "auto" | "could" | "hand";
export const wayOut = (p: PlatformId, o: { autoPost?: PlatformId[]; ready: boolean; test?: boolean }): WayOut => (!isMetaPlatform(p) ? "hand" : o.ready && !o.test && o.autoPost?.includes(p) ? "auto" : "could");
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
export async function publishTo(cfg: MetaConfig, platform: PlatformId, fileUrl: string, caption: string, o: { transport?: Transport; wait?: (ms: number) => Promise<unknown>; pollMs?: number; maxPolls?: number } = {}): Promise<Posted> {
  const { pageToken, igId } = await pageAccess(cfg, o.transport), call = <T>(m: "GET" | "POST", p: string, q: Record<string, string | number | boolean | undefined> = {}) => graph<T>(cfg, m, p, q, { token: pageToken, transport: o.transport });
  const wait = o.wait ?? sleep, page = cfg.pageId!;
  if (platform.startsWith("ig-")) {
    if (!igId) throw new MetaError("No Instagram business account is linked to the Page. Link it in Meta Business Suite, Settings, Linked accounts.");
    const video = platform === "ig-reel" || platform === "ig-story-video", story = platform === "ig-story" || platform === "ig-story-video";
    const c = await call<{ id: string }>("POST", `${igId}/media`, { [video ? "video_url" : "image_url"]: fileUrl, media_type: story ? "STORIES" : video ? "REELS" : undefined, caption: story ? undefined : caption, share_to_feed: platform === "ig-reel" ? true : undefined });
    // Instagram fetches and processes the file first; videos take a while
    for (let i = 0; i < (o.maxPolls ?? 60); i++) {
      const st = await call<{ status_code?: string; status?: string }>("GET", c.id, { fields: "status_code,status" });
      if (st.status_code === "FINISHED") break;
      if (st.status_code === "ERROR" || st.status_code === "EXPIRED") throw new MetaError(`Instagram could not process the file: ${st.status ?? st.status_code}`);
      if (i === (o.maxPolls ?? 60) - 1) throw new MetaError("Instagram is still processing the file after 5 minutes; nothing was posted. Try again later.");
      await wait(o.pollMs ?? 5000);
    }
    const pub = await call<{ id: string }>("POST", `${igId}/media_publish`, { creation_id: c.id });
    const link = await call<{ permalink?: string }>("GET", pub.id, { fields: "permalink" }).catch(() => ({ permalink: undefined }));
    return { id: pub.id, url: link.permalink };
  }
  if (platform === "fb-feed") { const r = await call<{ id: string; post_id?: string }>("POST", `${page}/photos`, { url: fileUrl, message: caption }); return { id: r.post_id ?? r.id, url: `https://www.facebook.com/${r.post_id ?? r.id}` }; }
  if (platform === "fb-story") {
    const ph = await call<{ id: string }>("POST", `${page}/photos`, { url: fileUrl, published: false });
    const r = await call<{ post_id?: string; success?: boolean }>("POST", `${page}/photo_stories`, { photo_id: ph.id }); return { id: r.post_id ?? ph.id };
  }
  if (platform === "fb-story-video") {
    const st = await call<{ video_id: string; upload_url: string }>("POST", `${page}/video_stories`, { upload_phase: "start" });
    await (o.transport ?? (async (url, init) => { const r = await fetch(url, init); return { status: r.status, json: await r.json().catch(() => null) }; }))(st.upload_url, { method: "POST", headers: { Authorization: `OAuth ${pageToken}`, file_url: fileUrl } })
      .then((r) => { if (r.status >= 400) throw new MetaError(`Facebook could not fetch the video (HTTP ${r.status})`); });
    const r = await call<{ post_id?: string; success?: boolean }>("POST", `${page}/video_stories`, { upload_phase: "finish", video_id: st.video_id }); return { id: r.post_id ?? st.video_id };
  }
  throw new MetaError(`${platform} cannot be posted automatically`);
}

/** Reach and interactions of one Instagram post or reel, with the Page token. Needs the instagram_manage_insights permission on the token;
 *  without it Meta says so and the studio keeps learning from the owner's decisions only. */
export async function readInsights(cfg: MetaConfig, mediaId: string, o: { transport?: Transport } = {}): Promise<{ reach?: number; interactions?: number }> {
  const { pageToken } = await pageAccess(cfg, o.transport);
  const j = await graph<{ data?: { name: string; values?: { value: number }[]; total_value?: { value: number } }[] }>(cfg, "GET", `${mediaId}/insights`, { metric: "reach,total_interactions" }, { token: pageToken, transport: o.transport });
  const v = (n: string) => { const m = j.data?.find((x) => x.name === n); const x = m?.total_value?.value ?? m?.values?.[0]?.value; return typeof x === "number" ? x : undefined; };
  return { reach: v("reach"), interactions: v("total_interactions") };
}
