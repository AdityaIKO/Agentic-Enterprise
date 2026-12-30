/** What the owner posts by hand: channels KCMAS cannot upload to (or is not connected to), and uploads that did not work. Pure.
 *  Everything is ready as soon as the edit is approved, so the owner may post or schedule it earlier than the suggested time. */
import type { Store } from "../types";
import { platformById, type PlatformId } from "../agents/content";
import type { ContentDay, Render } from "./types";
import type { WayOut } from "./publish";

export interface HandPost { dayId: string; date: string; slot: number; title: string; platform: PlatformId; name: string; time: string; due: boolean; file: string; thumb?: string; kind: "video" | "image"; w: number; h: number; done?: string; why?: string; again?: boolean /* KCMAS may send it again */; own?: boolean /* the caption is the owner's own text */ }
/** KCMAS sends this one itself, or has sent it. A file that was given to the owner before the network was connected stays his. */
const own = (d: ContentDay, p: PlatformId, way: WayOut) => { const o = d.published?.[p]; return o ? !o.error || !!o.retry : way === "auto" && !d.packaged[p]; };
/** Is this file for the owner to post (or has he ticked it)? */
export const forOwner = (d: ContentDay, p: PlatformId, way: WayOut) => { const r = d.versions.find((v) => v.id === d.chosen)?.renders.find((x) => x.platform === p); return ["approved", "done"].includes(d.status) && !!r?.file && !r.error && !own(d, p, way) && !(d.held?.[p] && !/not running/.test(d.held[p]!)); };
/** The open and finished hand posts of a day and the day before, by time; what is still open from yesterday comes first. */
export function handPosts(s: Pick<Store, "contentDays">, today: string, hhmm: string, way: (p: PlatformId, d: ContentDay) => WayOut): HandPost[] {
  const before = new Date(Date.parse(`${today}T12:00:00Z`) - 86400000).toISOString().slice(0, 10), out: HandPost[] = [];
  for (const d of s.contentDays ?? []) {
    if ((d.date !== today && d.date !== before) || !["approved", "done"].includes(d.status)) continue; const rs = d.versions.find((v) => v.id === d.chosen)?.renders ?? [];
    for (const { platform, time } of d.platforms) {
      const r: Render | undefined = rs.find((x) => x.platform === platform), done = d.handed?.[platform]; if (!r?.file || r.error || own(d, platform, way(platform, d)) || (d.held?.[platform] && !/not running/.test(d.held[platform]!)) || (d.date === before && done)) continue;
      out.push({ dayId: d.id, date: d.date, slot: d.slot ?? 1, title: d.title, platform, name: platformById(platform).name, time, due: d.date < today || hhmm >= time, file: r.file, thumb: r.thumb, kind: r.kind, w: r.plan.w, h: r.plan.h, done, why: d.published?.[platform]?.error, ...(d.own?.[platform] ? { own: true } : {}) });
    }
  }
  return out.sort((a, b) => Number(!!a.done) - Number(!!b.done) || a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
}
/** How many posts wait for the owner's hand right now: their time has come and they are not ticked. */
export const handDue = (d: ContentDay) => (["approved", "done"].includes(d.status) ? d.platforms.filter(({ platform: p }) => { const o = d.published?.[p]; return !!d.packaged[p] && !d.handed?.[p] && (!o || (!!o.error && !o.retry)); }).length : 0);
/** Where the owner posts it. */
export const OPEN: Partial<Record<PlatformId, [string, string]>> = {
  linkedin: ["LinkedIn", "https://www.linkedin.com/"], tiktok: ["TikTok", "https://www.tiktok.com/upload"], "x-post": ["X", "https://x.com/compose/post"], "yt-short": ["YouTube", "https://studio.youtube.com/"], "yt-video": ["YouTube", "https://studio.youtube.com/"], "yt-thumb": ["YouTube", "https://studio.youtube.com/"],
  "ig-feed": ["Instagram", "https://www.instagram.com/"], "ig-reel": ["Instagram", "https://www.instagram.com/"], "ig-story": ["Instagram", "https://www.instagram.com/"], "ig-story-video": ["Instagram", "https://www.instagram.com/"], "fb-feed": ["Facebook", "https://www.facebook.com/"], "fb-reel": ["Facebook", "https://www.facebook.com/"], "fb-story": ["Facebook", "https://www.facebook.com/"], "fb-story-video": ["Facebook", "https://www.facebook.com/"],
};
