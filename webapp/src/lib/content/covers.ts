/** The same picture does not open two posts on one social media (the owner's rule). What counts is what people see first: the photo of a picture post, the first
 *  shot of a video. Pictures that never opened a post there come first, then the one that was there longest ago; within the rest days (7, or as the owner sets
 *  it, 0 = never again) it is not allowed at all: the post is held back and the owner is asked for photos, it is never repeated silently. Pure. */
import type { Store } from "../types";
import { platformById, type PlatformId } from "../agents/content";
import { hamming, LIMITS, usable } from "./assets";
import { dayTexts, hooksFor, skipFor, type HookId } from "./copy";
import { fit, GOES, WANTED } from "./scenes";
import { LINES, lineProduct, type LineId } from "./lines";
import type { AngleId, ContentAsset, ContentDay, Render } from "./types";

/** How many days a picture rests before it may open a post on the same social media again. 0 = it never comes back. A story is gone after a day: two weeks are the most. */
export const REST_DAYS = 7, STORY_DAYS = 14;
type Rest = { settings?: { content?: { coverDays?: number } } };
export const restDays = (s: Rest) => s.settings?.content?.coverDays ?? REST_DAYS;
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
  return recent && (d.date >= today || d.status === "approved" /* late: it still goes out */) ? "planned" : null;
}
const alike = (a: ContentAsset, b: ContentAsset) => a.id === b.id || (!!a.dhash && !!b.dhash && hamming(a.dhash, b.dhash) <= LIMITS.nearDuplicate);

export interface Closed { ids: Set<string>; when: Map<string, string> /* asset -> date it was last seen there */; before: Set<string> /* opened a post there earlier; allowed again, but others come first */ }
/** The files that may not open a post in this place now: they, or a file that looks the same, opened another post on the same social media within the rest days.
 *  before: only posts that are out or go out earlier than this one (for a post that is made already). */
export function closedFor(s: Pick<Store, "contentDays" | "contentAssets"> & Rest, d: ContentDay, p: PlatformId, today: string, before = false): Closed {
  const rest = restDays(s), lib = s.contentAssets ?? [], when = new Map<string, string>(), early = new Set<string>(), same = new Map<string, string[]>(), mine = `${d.date} ${d.slot ?? 1}`;
  for (const x of s.contentDays ?? []) {
    if (x.id === d.id) continue;
    for (const { platform: q } of x.platforms) {
      if (network(q) !== network(p) || q === "yt-thumb") continue; const st = whereabouts(x, q, today); if (!st || (before && st === "planned" && `${x.date} ${x.slot ?? 1}` > mine)) continue;
      const days = Math.abs(Date.parse(d.date) - Date.parse(x.date)) / 86400000, soon = brief(q) || brief(p) ? days < Math.min(rest || STORY_DAYS, STORY_DAYS) : !rest || days < rest;
      const id = coverOf(renderOf(x, q))!; let ids = same.get(id); if (!ids) { const a = lib.find((y) => y.id === id); same.set(id, ids = a ? lib.filter((z) => alike(z, a)).map((z) => z.id) : [id]); } for (const y of ids) if (!soon) early.add(y); else if ((when.get(y) ?? "") < x.date) when.set(y, x.date);
    }
  }
  return { ids: new Set(when.keys()), when, before: new Set([...early].filter((y) => !when.has(y))) };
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
  return on ? `the opening picture was on ${net} already (${nice(on)}) and there is no other one for these words. Add new photos or clips in the Library` : never.has(cover) ? `it would open with the same picture as the other ${net} post of this idea. Add new photos or clips in the Library` : undefined;
}
/** Posts of a finished edit that have not gone out and would repeat a picture. */
export const repeats = (s: Pick<Store, "contentDays" | "contentAssets"> & Rest, d: ContentDay, today: string): PlatformId[] => d.platforms.map((x) => x.platform).filter((p) => p !== "yt-thumb" && whereabouts(d, p, today) === "planned" && closedFor(s, d, p, today, true).ids.has(coverOf(renderOf(d, p)) ?? ""));

/** What is closed for a new post, per social media. Asked once for all ideas of a day. */
export function closedNow(s: Pick<Store, "contentDays" | "contentAssets"> & Rest, date: string, platforms: PlatformId[], slot = 1, ever = false /* also what opened a post there long ago */): Map<string, Set<string>> {
  const d = { id: `new-${date}-${slot}`, date, slot, versions: [], platforms: [], packaged: {}, status: "brief" } as unknown as ContentDay, out = new Map<string, Set<string>>();
  for (const p of platforms) if (!brief(p) && p !== "yt-thumb" && !out.has(network(p))) { const c = closedFor(s, d, p, date); out.set(network(p), ever ? new Set([...c.ids, ...c.before]) : c.ids); } return out;
}
/** Pictures of a product that show what an opening line says and are good enough to open a post. */
export const picturesFor = (s: Pick<Store, "contentAssets">, line: LineId, hook: string): ContentAsset[] => usable(s.contentAssets ?? [], { line }).filter((a) => a.kind !== "music" && a.sight?.open !== 0 && fit(hook, a) >= GOES);
/** Is there such a picture for an opening line that may be used now, in every place that stays on the profile? 1 = everywhere, 0 = nowhere. */
export function hookStock(s: Store, line: LineId, hook: string, platforms: PlatformId[], closed: Map<string, Set<string>>): number {
  const stay = platforms.filter((p) => !brief(p) && p !== "yt-thumb"); if (!stay.length || !(s.contentAssets ?? []).length) return 1; const files = picturesFor(s, line, hook);
  const nets = [...new Set(stay.map(network))]; return nets.reduce((n, k) => { const here = stay.filter((p) => network(p) === k), have = files.filter((a) => !closed.get(k)?.has(a.id)).length; return n + Math.min(1, have / here.length); }, 0) / nets.length;
}
/** The same for an idea: as good as its best opening line. */
export function coverStock(s: Store, date: string, line: LineId, angle: AngleId, platforms: PlatformId[], closed: Map<string, Set<string>>): number {
  const p = lineProduct(line, s.products); return p ? Math.max(0, ...hooksFor(angle, p).map((h) => hookStock(s, line, h, platforms, closed))) : 1;
}
export interface Line { hook: HookId; stock: number; said: string /* when this product showed these words last, within three weeks */ }
/** The opening lines of an idea, the best first: words the library has pictures for, then words this product has not shown lately. */
export function openingLines(s: Store, date: string, line: LineId, angle: AngleId, platforms: PlatformId[], slot = 1, closed = closedNow(s, date, platforms, slot)): Line[] {
  const p = lineProduct(line, s.products); if (!p) return []; const said = new Map<string, string>();
  for (const d of s.contentDays ?? []) if (d.line === line && !(d.date === date && (d.slot ?? 1) === slot) && !["skipped", "failed"].includes(d.status) && Math.abs(Date.parse(date) - Date.parse(d.date)) <= 21 * 86400000) { const h = dayTexts(d.angle, p, "en", d.date, d.params.words ?? 0).hookId; if ((said.get(h) ?? "") < d.date) said.set(h, d.date); }
  return hooksFor(angle, p).map((hook, i) => ({ hook, stock: hookStock(s, line, hook, platforms, closed), said: said.get(hook) ?? "", i })).sort((a, b) => Number(b.stock >= 1) - Number(a.stock >= 1) || Number(!!a.said) - Number(!!b.said) || b.stock - a.stock || a.said.localeCompare(b.said) || a.i - b.i).map(({ i: _, ...x }) => x);
}
/** The opening line for a new post, as the number of steps from the line of the day (EditParams.words). not: lines the owner has just turned down. */
export function freshWords(s: Store, date: string, line: LineId, angle: AngleId, slot = 1, platforms: PlatformId[] = [], not: string[] = []): number {
  const p = lineProduct(line, s.products), l = openingLines(s, date, line, angle, platforms, slot), best = l.find((x) => !not.includes(x.hook)) ?? l[0]; return p && best ? skipFor(angle, p, date, best.hook) : 0;
}
/** What to film: per product the subjects no usable picture shows. */
export function wishes(s: Store): { line: LineId; name: string; missing: string[] }[] {
  return LINES.flatMap((l) => { if (!usable(s.contentAssets ?? [], { line: l.id }).some((a) => a.kind !== "music")) return []; const missing = [...new Set((["burn", "size", "lab", "moq", "from"] as const).filter((h) => picturesFor(s, l.id, h).length < 2).map((h) => WANTED[h]))]; return missing.length ? [{ line: l.id, name: l.name, missing }] : []; });
}
/** For the owner: how many photos and clips have not opened a post on Instagram yet (or the first other social media in use), and for how many days all of them
 *  last before one has to come back. */
export function runway(s: Store, platforms: PlatformId[], perDay: number, today: string): { net: string; left: number; days: number; rest: number } | null {
  const net = ["ig", "fb", "yt", "tiktok", "linkedin"].find((n) => platforms.some((p) => network(p) === n && !brief(p))); if (!net) return null; const here = platforms.filter((p) => network(p) === net && !brief(p) && p !== "yt-thumb"), d = { id: "x", date: today, versions: [], platforms: [], packaged: {}, status: "brief" } as unknown as ContentDay, no = closedFor(s, d, here[0], today);
  const all = (s.contentAssets ?? []).filter((a) => a.kind !== "music" && !a.archived && a.rights && a.quality.level !== "bad" && a.sight?.open !== 0), left = all.filter((a) => !no.ids.has(a.id) && !no.before.has(a.id)).length; return { net: NETWORK[net], left, days: Math.floor((restDays(s) ? all.filter((a) => !no.ids.has(a.id)).length : left) / Math.max(1, here.length * perDay)), rest: restDays(s) };
}
