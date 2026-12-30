/** The picture expert: looks at every photo and clip of the library once and writes down what is really in it (scenes.ts has the words for it). A clip is looked
 *  at in several moments, so the editor knows its good seconds and leaves out a blurry pan or an empty room. The look also notes watermarks and other companies'
 *  logos, so the board does not have to ask again. Server only; without a model that reads pictures the owner's labels count, as before. */
import sharp from "sharp";
import type { Store } from "../types";
import { load, transact, audit } from "../store";
import { mediaEndpoint, askImages, type MediaEndpoint } from "../ai/media";
import { savingNow } from "../ai/route";
import { withBrief } from "../agents/briefs";
import { LIMITS } from "./assets";
import { LOOK_RULE } from "./board";
import { assetFile } from "./library";
import { lineById } from "./lines";
import { frameAt, pictureFacts } from "./media";
import { isScene, mislabelled, SCENES, type Moment, type Scene, type Sight } from "./scenes";
import type { ContentAsset } from "./types";

/** Goes up when the question changes; files with an older look are looked at once more. */
export const SIGHT_RULE = 1;
type Fetch = NonNullable<Parameters<typeof askImages>[4]>["fetch"];
const SYSTEM = "You are the picture expert of a charcoal exporter (brand KrakaCoal). You see photos, or moments of one clip in their order. Say what is REALLY visible, not what it may be meant for; the words of a post are chosen by your answer. "
  + `For every picture choose one to three scenes, the most prominent first, from this list only: ${Object.entries(SCENES).map(([k, v]) => `"${k}" = ${v.ask}`).join("; ")}. `
  + "A room, wall, door or floor where no product is the main thing is \"place\", also when drying racks stand far away in it. Boxes are \"boxes\" even if charcoal is probably inside. \"lab\" needs something that is being measured or tested, or a document; a temperature control box on a wall is not a test. "
  + '"clear": false when the picture is smeared by movement, out of focus, too dark to recognise, or the camera is swinging past. "open": how good it is as the first picture people see: 3 the product or its use is large, sharp and attractive; 2 fine; 1 weak; 0 not usable (blurred, empty place, nothing to recognise). '
  + '"watermark": any stamp or app mark laid over the picture. "foreign_logo": a readable name or logo of another company on the product or its packaging; the signs of a shipping line, container maker, truck or forklift do not count. "shows": what is seen, at most twelve words. '
  + 'Reply with JSON only: {"pictures": [{"n": number, "scenes": ["..."], "clear": true or false, "open": 0 to 3, "watermark": true or false, "foreign_logo": true or false, "shows": "..."}], "whole": "one short sentence on what is seen altogether"}. One entry for every picture.';

interface Look { scenes: Scene[]; clear: boolean; open: number; watermark: boolean; foreignLogo: boolean; shows: string }
function readLooks(j: Record<string, unknown>, n: number): (Look | null)[] {
  const list = Array.isArray(j.pictures) ? (j.pictures as Record<string, unknown>[]) : [];
  return Array.from({ length: n }, (_, i) => {
    const x = list.find((y) => Number(y?.n) === i + 1); if (!x) return null; const scenes = (Array.isArray(x.scenes) ? x.scenes : []).filter(isScene).slice(0, 3); if (!scenes.length) return null;
    return { scenes, clear: x.clear !== false, open: Math.max(0, Math.min(3, Math.round(Number(x.open) || 0))), watermark: x.watermark === true, foreignLogo: x.foreign_logo === true, shows: String(x.shows ?? "").replace(/\s+/g, " ").trim().slice(0, 140) };
  });
}

/** When a clip is looked at: the middle of equal parts, one about every second and a half. */
export const moments = (duration: number): number[] => { const n = Math.min(10, Math.max(3, Math.round(duration / 1.5))); return Array.from({ length: n }, (_, i) => +(((i + 0.5) * duration) / n).toFixed(2)); };
export interface Eyes { ep?: MediaEndpoint | null; fetch?: Fetch; photo?: (a: ContentAsset) => Promise<Buffer>; frame?: (a: ContentAsset, t: number) => Promise<Buffer>; sharpness?: (b: Buffer) => Promise<number> }
const small = (a: ContentAsset) => sharp(assetFile(a), { failOn: "none" }).rotate().resize(720, 720, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
const still = async (a: ContentAsset, t: number) => sharp(await frameAt(assetFile(a), t, 640)).resize(640, 640, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 78 }).toBuffer();
const about = (a: ContentAsset) => (a.line === "all" ? "" : ` Filed by the owner under: ${lineById(a.line)?.name ?? a.line}.`);

export interface Seen { id: string; sight: Sight; vision: NonNullable<ContentAsset["vision"]> }
const vision = (l: Look[], model: string, shows: string): Seen["vision"] => ({ at: new Date().toISOString(), model, watermark: l.some((x) => x.watermark), foreignLogo: l.some((x) => x.foreignLogo), blurry: !l.some((x) => x.clear), notes: shows, rule: LOOK_RULE });
const count = (l: Look[]): Scene[] => { const n = new Map<Scene, number>(); for (const x of l) x.scenes.forEach((s, i) => n.set(s, (n.get(s) ?? 0) + 3 - i)); return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([s]) => s).slice(0, 4); };

/** Looks at up to four photos, or at one clip. */
export async function lookAt(list: ContentAsset[], o: Eyes = {}): Promise<Seen[] | { skipped: string }> {
  const ep = o.ep === undefined ? mediaEndpoint("vision") : o.ep; if (!ep) return { skipped: "no image model set (AI_MODEL_VISION in webapp/.env)" }; if (!list.length) return [];
  const clip = list[0].kind === "video" ? list[0] : null, at = clip ? moments(clip.duration ?? 3) : [], system = withBrief("Content studio agent", SYSTEM), now = new Date().toISOString();
  const pics: Buffer[] = clip ? [] : await Promise.all(list.map(o.photo ?? small)); if (clip) for (let i = 0; i < at.length; i += 3) pics.push(...(await Promise.all(at.slice(i, i + 3).map((t) => (o.frame ?? still)(clip, t)))));
  const r = await askImages("content.sight", system, pics, clip ? `${pics.length} moments of one clip, in order.${about(clip)}` : `${pics.length} separate photos.${list.map((a, i) => about(a) && ` Photo ${i + 1}:${about(a)}`).join("")}`, { ep, fetch: o.fetch }); if (!r.ok) return { skipped: r.error };
  const looks = readLooks(r.json, pics.length);
  if (!clip) return list.flatMap((a, i) => { const l = looks[i]; return l ? [{ id: a.id, sight: { at: now, model: ep.model, rule: SIGHT_RULE, shows: l.shows, scenes: l.scenes, open: l.clear ? l.open : 0 }, vision: vision([l], ep.model, l.shows) }] : []; });
  const good = looks.filter((x): x is Look => !!x); if (good.length < pics.length / 2) return [];                                       // half an answer is no answer: asked again later
  const sharpOf = o.sharpness ?? (async (b: Buffer) => (await pictureFacts(b)).sharpness), edges = await Promise.all(pics.map((b) => sharpOf(b).catch(() => 99)));
  const m: Moment[] = looks.flatMap((l, i) => (l ? [{ t: at[i], scenes: l.scenes, clear: l.clear && edges[i] >= LIMITS.blurry * 0.75, open: l.open }] : [])), seen = m.filter((x) => x.clear), shows = String((r.json as { whole?: unknown }).whole ?? good[0].shows).replace(/\s+/g, " ").trim().slice(0, 200);
  return [{ id: clip.id, sight: { at: now, model: ep.model, rule: SIGHT_RULE, shows, scenes: count(good.filter((_, i) => m[i]?.clear)).length ? count(good.filter((_, i) => m[i]?.clear)) : count(good), open: Math.max(0, ...seen.map((x) => x.open)), moments: m }, vision: vision(good, ep.model, shows) }];
}

const usableFile = (a: ContentAsset) => a.kind !== "music" && !a.archived && a.quality.level !== "bad" && a.rights;
export const unseen = (lib: ContentAsset[]) => lib.filter((a) => usableFile(a) && a.sight?.rule !== SIGHT_RULE);
const g = globalThis as unknown as { __sight?: { busy: boolean; failed: Map<string, number>; until: number } };
const state = () => (g.__sight ??= { busy: false, failed: new Map(), until: 0 });
export const looking = () => !!g.__sight?.busy;
/** Files in the order they are looked at, in groups for one question each: clips alone, photos four at a time. */
export function groups(list: ContentAsset[]): ContentAsset[][] { const photos = list.filter((a) => a.kind === "image"), out: ContentAsset[][] = list.filter((a) => a.kind === "video").map((a) => [a]); for (let i = 0; i < photos.length; i += 4) out.push(photos.slice(i, i + 4)); return out; }
function keep(seen: Seen[]) {
  if (seen.length) transact((s: Store) => { for (const x of seen) { const a = s.contentAssets?.find((y) => y.id === x.id); if (!a) continue; a.sight = x.sight; a.vision = x.vision; if (mislabelled(a)) audit(s, "Picture expert", "asset.seen", `${a.id}: labelled ${a.shot}, shows ${a.sight.scenes.join(", ")}`); } });
}
/** Looks at the given files (or all that nobody has looked at yet) and keeps what was seen. Two questions at a time; stops when the model does not answer. */
export async function see(o: { ids?: string[]; max?: number; again?: boolean } & Eyes = {}): Promise<{ seen: number; left: number; skipped?: string }> {
  const st = state(), lib = load().contentAssets ?? [], want = o.ids ? lib.filter((a) => o.ids!.includes(a.id) && usableFile(a) && (o.again || a.sight?.rule !== SIGHT_RULE)) : unseen(lib).filter((a) => (st.failed.get(a.id) ?? 0) < 3), jobs = groups(want).slice(0, o.max ?? 99); let seen = 0, skipped: string | undefined;
  const work = async () => { for (let j = jobs.shift(); j && !skipped; j = jobs.shift()) { const r = await lookAt(j, o).catch((e: Error) => ({ skipped: e.message.slice(0, 160) })); if ("skipped" in r) { skipped = r.skipped; if (!/limit|paused|cap of/i.test(r.skipped)) for (const a of j) st.failed.set(a.id, (st.failed.get(a.id) ?? 0) + 1); break; } for (const a of j) if (!r.some((x) => x.id === a.id)) st.failed.set(a.id, (st.failed.get(a.id) ?? 0) + 1); keep(r); seen += r.length; } };
  await Promise.all([work(), work()]); return { seen, left: unseen(load().contentAssets ?? []).length, ...(skipped ? { skipped } : {}) };
}
/** In the background, a few files with every pass, until all are known. It waits when the plan runs low: the library can wait, letters to buyers cannot. */
export async function sightTick(now = Date.now()): Promise<number> {
  const st = state(); if (st.busy || now < st.until || !mediaEndpoint("vision") || !unseen(load().contentAssets ?? []).some((a) => (st.failed.get(a.id) ?? 0) < 3) || savingNow()) return 0;
  st.busy = true; try { const r = await see({ max: 4 }); if (r.skipped) st.until = now + 10 * 60000; return r.seen; } finally { st.busy = false; }
}
