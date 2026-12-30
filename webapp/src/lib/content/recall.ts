/** What the studio remembers before it makes something new: the posts of the last two weeks with their words and pictures, and which seconds of which clip people
 *  saw in the last seven days. The editor takes something else as long as there is something else; the idea maker reads the list before it chooses. Pure. */
import type { Store } from "../types";
import type { PlatformId } from "../agents/content";
import { dayTexts } from "./copy";
import { coverOf, network, NETWORK, renderOf, whereabouts } from "./covers";
import { lineById, lineProduct } from "./lines";
import { angleById } from "./plan";
import { engagement } from "./learn";
import type { ContentDay } from "./types";

export const MEMORY_DAYS = 14, SHOT_DAYS = 7;
const DAY = 86400000, gap = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / DAY;
/** A stretch of a file that was on screen. */
export interface Shown { id: string; from: number; to: number; date: string }
/** What people saw on this social media lately, in other posts: the same seconds are not cut in again while others are there. */
export function shownOn(s: Pick<Store, "contentDays">, d: Pick<ContentDay, "id" | "date">, p: PlatformId, days = SHOT_DAYS): Shown[] {
  const out: Shown[] = []; for (const x of s.contentDays ?? []) {
    if (x.id === d.id || gap(d.date, x.date) > days) continue; for (const { platform: q } of x.platforms) { if (network(q) !== network(p) || !whereabouts(x, q, d.date)) continue; for (const sl of renderOf(x, q)?.plan.slots ?? []) if (sl.assetId) out.push({ id: sl.assetId, from: sl.start, to: sl.start + (sl.still ? 0 : sl.dur), date: x.date }); }
  } return out;
}
export interface Past { id: string; date: string; slot: number; line: string; topic: string; headline: string; covers: { net: string; id: string; shows: string }[]; liked?: number /* reactions per 100 people reached */ }
/** The posts of the last days, the newest first. */
export function recentPosts(s: Pick<Store, "contentDays" | "contentAssets" | "products">, date: string, o: { days?: number; but?: string } = {}): Past[] {
  const lib = s.contentAssets ?? [];
  return (s.contentDays ?? []).filter((d) => d.id !== o.but && d.date <= date && gap(date, d.date) <= (o.days ?? MEMORY_DAYS) && !["skipped", "failed"].includes(d.status)).sort((a, b) => b.date.localeCompare(a.date) || (b.slot ?? 1) - (a.slot ?? 1)).map((d) => {
    const seen = new Map<string, { net: string; id: string; shows: string }>(); for (const { platform: p } of d.platforms) { const id = coverOf(renderOf(d, p)); if (!id || p === "yt-thumb" || seen.has(`${network(p)}${id}`)) continue; const a = lib.find((x) => x.id === id); seen.set(`${network(p)}${id}`, { net: NETWORK[network(p)] ?? network(p), id, shows: a?.sight?.shows || (a ? `${a.shot} picture` : "a picture that is no longer in the library") }); }
    const nums = Object.values(d.insights ?? {}).map((x) => engagement(x ?? {})).filter((x): x is number => x !== null);
    return { id: d.id, date: d.date, slot: d.slot ?? 1, line: lineById(d.line)?.name ?? d.line, topic: angleById(d.angle)?.name ?? d.angle, headline: dayTexts(d.angle, lineProduct(d.line, s.products), "en", d.date, d.params.words ?? 0).hook, covers: [...seen.values()], ...(nums.length ? { liked: +((nums.reduce((a, b) => a + b, 0) / nums.length) * 100).toFixed(1) } : {}) };
  });
}
/** The memory as short lines, for the idea maker and the copywriter. */
export const pastLines = (l: Past[]) => l.map((p) => `${p.date}${p.slot > 1 ? ` (post ${p.slot})` : ""}: ${p.line}, ${p.topic.toLowerCase()}, headline "${p.headline}"${p.covers[0] ? `, first picture: ${p.covers[0].shows}` : ""}${p.liked !== undefined ? `, ${p.liked} reactions per 100 people` : ""}`);
