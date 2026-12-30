/** No picture opens two posts on the same social media (the owner's rule). What counts is what people see first: the photo of a picture post, the first shot of
 *  a video. Posts that stay on the profile never share it. A story is gone after a day, so it only keeps two weeks apart from everything else there. When no
 *  new picture is left, the post is held back and the owner is asked for photos; it is never repeated silently. Pure. */
import type { Store } from "../types";
import { platformById, type PlatformId } from "../agents/content";
import { hamming, LIMITS, usable } from "./assets";
import { dayTexts, showsFor } from "./copy";
import { lineProduct, type LineId } from "./lines";
import type { AngleId, ContentAsset, ContentDay, Render } from "./types";

export const STORY_DAYS = 14;
/** Instagram, Facebook, YouTube and so on: a reel and a feed post of one account stand on the same profile. */
export const network = (p: PlatformId) => p.split("-")[0];
export const NETWORK: Record<string, string> = { ig: "Instagram", fb: "Facebook", yt: "YouTube", tiktok: "TikTok", linkedin: "LinkedIn", x: "X", wa: "WhatsApp" };
const brief = (p: PlatformId) => /story|status/.test(p);
export const renderOf = (d: ContentDay, p: PlatformId): Render | undefined => d.versions.find((v) => v.id === d.chosen)?.renders.find((r) => r.platform === p);
export const coverOf = (r: Render | undefined) => r?.plan.slots[0]?.assetId;

/** Is this post out, still going out, or neither? */
export function whereabouts(d: ContentDay, p: PlatformId, today: string): "out" | "planned" | null {
  const o = d.published?.[p]; if (d.handed?.[p] || (o && !o.error)) return "out"; if (!coverOf(renderOf(d, p)) || ["skipped", "failed", "brief"].includes(d.status) && !d.packaged[p]) return null;
  const recent = Date.parse(today) - Date.parse(d.date) <= 86400000; if (o?.error) return recent ? "planned" : null; if (d.held?.[p]) return null;
  if (d.packaged[p]) return "out";                       // given to the owner to post by hand
  return recent && d.date >= today ? "planned" : null;
}
const alike = (a: ContentAsset, b: ContentAsset) => a.id === b.id || (!!a.dhash && !!b.dhash && hamming(a.dhash, b.dhash) <= LIMITS.nearDuplicate);

export interface Closed { ids: Set<string>; when: Map<string, string> /* asset -> date it was last seen there */ }
/** The files that may not open a post in this place any more: they, or a file that looks the same, opened another post on the same social media. before: only
 *  posts that are out or go out earlier than this one (for a post that is made already). */
export function closedFor(s: Pick<Store, "contentDays" | "contentAssets">, d: ContentDay, p: PlatformId, today: string, before = false): Closed {
  const lib = s.contentAssets ?? [], when = new Map<string, string>(), same = new Map<string, string[]>(), mine = `${d.date} ${d.slot ?? 1}`;
  for (const x of s.contentDays ?? []) {
    if (x.id === d.id) continue;
    for (const { platform: q } of x.platforms) {
      if (network(q) !== network(p) || q === "yt-thumb") continue; const st = whereabouts(x, q, today); if (!st || (before && st === "planned" && `${x.date} ${x.slot ?? 1}` > mine)) continue;
      if ((brief(q) || brief(p)) && Math.abs(Date.parse(d.date) - Date.parse(x.date)) > STORY_DAYS * 86400000) continue;
      const id = coverOf(renderOf(x, q))!; let ids = same.get(id); if (!ids) { const a = lib.find((y) => y.id === id); same.set(id, ids = a ? lib.filter((z) => alike(z, a)).map((z) => z.id) : [id]); } for (const y of ids) if ((when.get(y) ?? "") < x.date) when.set(y, x.date);
    }
  }
  return { ids: new Set(when.keys()), when };
}
/** What already opens this same post in other places of the account: a feed post and a reel never share it; a story should differ, too, while there is a choice. */
export function besideIt(made: Render[], p: PlatformId, lib: ContentAsset[]): { never: Set<string>; rather: Set<string> } {
  const never = new Set<string>(), rather = new Set<string>();
  for (const r of made) { if (r.platform === p || network(r.platform) !== network(p) || r.platform === "yt-thumb" || p === "yt-thumb") continue; const id = coverOf(r), a = lib.find((x) => x.id === id); if (!id) continue; for (const y of a ? lib.filter((z) => alike(z, a)) : [{ id }]) (brief(r.platform) || brief(p) ? rather : never).add(y.id); }
  return { never, rather };
}
const nice = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
/** Why this post may not go out as it is, or nothing. */
export function repeatNote(p: PlatformId, cover: string | undefined, closed: Closed, never: Set<string> = new Set()): string | undefined {
  if (!cover || p === "yt-thumb") return undefined; const net = NETWORK[network(p)] ?? platformById(p).name, on = closed.when.get(cover);
  return on ? `the opening picture was on ${net} already (${nice(on)}) and there is no new one for this product. Add new photos or clips in the Library` : never.has(cover) ? `it would open with the same picture as the other ${net} post of this idea. Add new photos or clips in the Library` : undefined;
}
/** Posts of a finished edit that have not gone out and would repeat a picture. */
export const repeats = (s: Pick<Store, "contentDays" | "contentAssets">, d: ContentDay, today: string): PlatformId[] => d.platforms.map((x) => x.platform).filter((p) => p !== "yt-thumb" && whereabouts(d, p, today) === "planned" && closedFor(s, d, p, today, true).ids.has(coverOf(renderOf(d, p)) ?? ""));

/** What is closed for a new post, per social media. Asked once for all ideas of a day. */
export function closedNow(s: Pick<Store, "contentDays" | "contentAssets">, date: string, platforms: PlatformId[], slot = 1): Map<string, Set<string>> { const d = { id: `new-${date}-${slot}`, date, slot, versions: [], platforms: [], packaged: {}, status: "brief" } as unknown as ContentDay, out = new Map<string, Set<string>>(); for (const p of platforms) if (!brief(p) && p !== "yt-thumb" && !out.has(network(p))) out.set(network(p), closedFor(s, d, p, date).ids); return out; }
/** Is there a new opening picture for an idea, in every place that stays on the profile? 1 = everywhere, 0 = nowhere. */
export function coverStock(s: Store, date: string, line: LineId, angle: AngleId, platforms: PlatformId[], closed: Map<string, Set<string>>): number {
  const stay = platforms.filter((p) => !brief(p) && p !== "yt-thumb"); if (!stay.length || !(s.contentAssets ?? []).length) return 1; const product = lineProduct(line, s.products), words = product ? new Set<string>([0, 1, 2, 3].flatMap((k) => showsFor(dayTexts(angle, product, "en", date, k).hookId))) : undefined, files = usable(s.contentAssets ?? [], { line }).filter((a) => a.kind !== "music" && (!words || words.has(a.shot)));
  const nets = [...new Set(stay.map(network))]; return nets.reduce((n, k) => { const here = stay.filter((p) => network(p) === k), have = files.filter((a) => !closed.get(k)?.has(a.id)).length; return n + Math.min(1, have / here.length); }, 0) / nets.length;
}
/** The opening line for a new post: one that this product has not shown in the last three weeks, as long as there is one. */
export function freshWords(s: Store, date: string, line: LineId, angle: AngleId, from = 0): number {
  const product = lineProduct(line, s.products); if (!product) return from; const said = new Map<string, string>();
  for (const d of s.contentDays ?? []) if (d.line === line && !["skipped", "failed"].includes(d.status) && Math.abs(Date.parse(date) - Date.parse(d.date)) <= 21 * 86400000) { const h = dayTexts(d.angle, product, "en", d.date, d.params.words ?? 0).hook; if ((said.get(h) ?? "") < d.date) said.set(h, d.date); }
  const all = [0, 1, 2, 3, 4, 5].map((k) => from + k), at = (k: number) => said.get(dayTexts(angle, product, "en", date, k).hook) ?? ""; return all.find((k) => !at(k)) ?? [...all].sort((a, b) => at(a).localeCompare(at(b)) || a - b)[0];
}
/** For the owner: how many photos and clips have not opened a post on Instagram yet (or the first other social media in use), and for how many days they last. */
export function runway(s: Store, platforms: PlatformId[], perDay: number, today: string): { net: string; left: number; days: number } | null {
  const net = ["ig", "fb", "yt", "tiktok", "linkedin"].find((n) => platforms.some((p) => network(p) === n && !brief(p))); if (!net) return null; const here = platforms.filter((p) => network(p) === net && !brief(p) && p !== "yt-thumb"), d = { id: "x", date: today, versions: [], platforms: [], packaged: {}, status: "brief" } as unknown as ContentDay, no = closedFor(s, d, here[0], today).ids;
  const left = (s.contentAssets ?? []).filter((a) => a.kind !== "music" && !a.archived && a.rights && a.quality.level !== "bad" && !no.has(a.id)).length; return { net: NETWORK[net], left, days: Math.floor(left / Math.max(1, here.length * perDay)) };
}
