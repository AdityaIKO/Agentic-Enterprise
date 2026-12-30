/** Editor rules, pure: turns the day's brief and the owner's footage into an edit plan per platform (which shot, from where, how long, which words).
 *  House style: real footage only, a buyer's question in the first 2 seconds, then the answer over the running footage, a clean shot
 *  in between, one picture melting into the next (box look: hard cuts, words on a panel), natural colour, levelled loudness, and an ending with the website. Pictures of one day use different photos and layouts per platform. */
import type { Product } from "../types";
import { platformById, type LangId, type PlatformId } from "../agents/content";
import { justUsed, usable } from "./assets";
import { ownerOrder, whyNotUsable } from "./pick";
import { angleById } from "./plan";
import { dayTexts, plainName } from "./copy";
import { fit, fitScenes, GOES, partsOf, scenesFor, scenesOf, worth, type Scene } from "./scenes";
import type { Shown } from "./recall";
import type { ContentAsset, ContentDay, EditParams, EditPlan, EditSlot } from "./types";

export const STYLE = { cardSec: 2.6, hookSec: 2.0, endSec: 2.5, shotVertical: 1.8, shotLandscape: 2.6, minShot: 1.0, maxShotVertical: 3.6, maxShotLandscape: 4.8, maxCardSec: 3.6, maxEndSec: 3.5, maxWords: 9, minTextHold: 1.6, minText: 26, skipStart: 0.4, lufs: -14, minContrast: 4.5, maxEnlarge: 1.7, meltFrames: 14 };
export const DEFAULT_SECONDS: Partial<Record<PlatformId, number>> = { "yt-video": 30, "yt-short": 20 };
export const videoSeconds = (platform: PlatformId, wanted: number) => { const p = platformById(platform); return Math.min(p.secMax ?? 60, Math.max(p.secMin ?? 5, DEFAULT_SECONDS[platform] ?? wanted)); };

interface Choice { asset: ContentAsset; start: number; dur: number; still: boolean }
type Want = (scenes: Scene[]) => number;                                                 // how well scenes go with the words, 0 to 3
interface Ask { min?: number /* worse than this is not taken */; skip?: number; only?: (a: ContentAsset) => boolean; opens?: boolean /* the first picture people see */ }
/** Takes the next picture for a shot: a part of a clip that shows what the words say, or a photo. A different part of a clip each time, so no frame is shown twice, and
 *  not the seconds people saw in the last days (seen) while there are others. Photos are used once per video. */
class Picker {
  private taken = new Map<string, [number, number][]>(); private uses = new Map<string, number>(); private stills = new Set<string>(); private last = "";
  /** owner: the owner's picks in their order. They come before anything else, in that order, whatever they show. */
  constructor(private pool: ContentAsset[], private owner: string[] = [], private seen: Shown[] = []) {}
  /** Free stretches of a part, without what this video or (old) the last days have used. */
  private free(a: ContentAsset, from: number, to: number, old: boolean): [number, number][] {
    const no = [...(this.taken.get(a.id) ?? []), ...(old ? this.seen.filter((x) => x.id === a.id).map((x): [number, number] => [x.from, x.to]) : [])].sort((x, y) => x[0] - y[0]), out: [number, number][] = []; let at = from;
    for (const [f, t] of no) { if (t + 0.2 <= at || f >= to) continue; if (f - 0.1 > at) out.push([at, f - 0.1]); at = Math.max(at, t + 0.2); } if (to > at) out.push([at, to]); return out;
  }
  private best(a: ContentAsset, want: Want, dur: number, o: Ask): { score: number; open: number; again: boolean; start: number; dur: number } | null {
    if (a.kind === "image") return this.stills.has(a.id) ? null : { score: want(scenesOf(a)), open: a.sight?.open ?? 2, again: this.seen.some((x) => x.id === a.id), start: 0, dur };
    let top: ReturnType<Picker["best"]> = null; const long = a.duration ?? 0;
    const parts = partsOf(a, Math.min(STYLE.skipStart, Math.max(0, long - dur - 0.1))); if (!parts.length && this.owner.includes(a.id)) parts.push({ from: 0, to: long - 0.1, scenes: scenesOf(a), open: 0 });      // nothing clear in it, but the owner wants it
    for (const p of parts) for (const old of [true, false]) {
      const spot = this.free(a, p.from, p.to, old).filter(([f, t]) => t - f >= STYLE.minShot).sort((x, y) => Number(y[1] - y[0] >= dur) - Number(x[1] - x[0] >= dur) || x[0] - y[0])[0]; if (!spot) continue;
      const c = { score: want(p.scenes), open: p.open, again: !old && this.seen.some((x) => x.id === a.id), start: +spot[0].toFixed(2), dur: +Math.min(dur, spot[1] - spot[0]).toFixed(2) }, v = (x: NonNullable<typeof top>) => x.score * 10 + (o.opens ? x.open * 2 : 0) - (x.again ? 12 : 0) + (x.dur >= dur - 0.01 ? 1 : 0);
      if (!top || v(c) > v(top)) top = c; break;                                                      // the fresh stretch counts; the used one only when no fresh one is left
    } return top;
  }
  take(want: Want, dur: number, o: Ask = {}): Choice | null {
    const n = (a: ContentAsset) => this.uses.get(a.id) ?? 0, mine = (a: ContentAsset) => this.owner.indexOf(a.id), can = (o.only ? this.pool.filter(o.only) : this.pool).flatMap((a, i) => { const b = this.best(a, want, dur, o); return b && (mine(a) >= 0 || (b.score >= (o.min ?? 0) && !(o.opens && a.sight && b.open === 0))) ? [{ a, i, b }] : []; });
    // the owner's picks first, in their order, the least used first (so each pick appears before any repeats); then the library: what shows the words comes first,
    // then what people have not just seen, among them the least used so far, a moving clip before a photo; never the clip that was just on screen while another one fits
    const rank = ({ a, b }: (typeof can)[number]) => (mine(a) >= 0 ? n(a) * 100 + mine(a) : 10000 + (3 - b.score) * 100 + (b.again ? 120 : 0) + (o.opens ? (3 - b.open) * 25 : 0) + n(a) * 10 + (a.kind === "image" ? 5 : 0)) + (a.id === this.last ? 20000 : 0);     // a different clip beats a jump cut within the same clip
    const x = can.sort((p, q) => rank(p) - rank(q) || p.i - q.i)[o.skip ?? 0]; if (!x) return null; const { a, b } = x;
    if (a.kind === "image") this.stills.add(a.id); else this.taken.set(a.id, [...(this.taken.get(a.id) ?? []), [b.start, b.start + b.dur]]);
    this.uses.set(a.id, n(a) + 1); this.last = a.id; return { asset: a, start: b.start, dur: b.dur, still: a.kind === "image" };
  }
}

/** Footage of another shape than the platform (a landscape clip in a vertical video): it is shown above the panel, whole width, instead of a thin crop blown up. */
export const framed = (plan: Pick<EditPlan, "w" | "h" | "params">, a: Pick<ContentAsset, "w" | "h">) =>
  plan.params.frame === "framed" || (plan.params.frame !== "fill" && !!a.w && !!a.h && (a.w / a.h) / (plan.w / plan.h) > 1.4);

/** Which photo of the ranking a platform takes and which layout it starts from, so the same day looks different on each platform and each platform changes from day to day. */
const IMAGE_SEAT: Partial<Record<PlatformId, number>> = { "ig-feed": 0, "wa-status": 1, "fb-feed": 2, linkedin: 3, "x-post": 1, "ig-story": 2, "fb-story": 3, "yt-thumb": 0 };
type Looks = Partial<Record<PlatformId, ("panel" | "paper" | "photo")[]>>;
const SOFT: Looks = { "ig-feed": ["photo", "panel"], "fb-feed": ["panel", "photo"], linkedin: ["paper", "photo"], "wa-status": ["photo", "panel"], "ig-story": ["panel", "photo"], "fb-story": ["photo", "panel"], "x-post": ["panel", "photo"], "yt-thumb": ["photo", "panel"] };
const LAYOUTS: Looks = { "ig-feed": ["photo", "panel", "paper"], "fb-feed": ["panel", "paper", "photo"], linkedin: ["paper"], "wa-status": ["photo", "panel"], "ig-story": ["panel", "photo"], "fb-story": ["photo", "panel"], "x-post": ["panel", "paper"], "yt-thumb": ["photo", "panel"] };
const dayNo = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / 86400000) || 0;

/** One edit plan for one platform. Variant B opens on a different shot, cuts a little faster and changes the order of the middle shots. */
export function planEdit(day: DayFields, product: Product, platform: PlatformId, variant: "A" | "B", library: ContentAsset[], params: EditParams = day.params, bar: { hard: Set<string>; soft: Set<string>; seen?: Shown[] } = { hard: new Set(), soft: new Set() } /* may not, and should not, open this post; what people saw there lately */): EditPlan {
  const soft = params.look !== "box", as = soft ? { look: "soft" as const } : {}, plat = platformById(platform), angle = angleById(day.angle)!, lang: LangId = day.screenLang, tx = dayTexts(day.angle, product, lang, day.date, params.words ?? 0), kicker = plainName(product, lang, platform) ?? tx.kicker;
  const avoid = new Set(params.avoid ?? []), all = usable(library, { line: day.line, today: day.date }).filter((a) => a.kind !== "music");
  // footage the owner chose: used as chosen (never swapped for "avoid"), in the owner's order with the opening shot first
  const fp = day.footage, picked = fp ? ownerOrder(fp).map((id) => library.find((a) => a.id === id)).filter((a): a is ContentAsset => !!a && !whyNotUsable(a)) : [];
  const mine = picked.filter((a) => a.kind !== "music"), myMusic = picked.find((a) => a.kind === "music");
  const kept = all.filter((a) => !avoid.has(a.id)), libPool = kept.length >= 2 && (kept.some((a) => fit(tx.hookId, a) >= GOES) || !all.some((a) => fit(tx.hookId, a) >= GOES)) ? kept : all;          // flagged footage is avoided only while enough is left, and never the only picture that shows what the headline says
  const pool = !fp ? libPool : fp.mode === "only" ? mine : [...mine, ...libPool.filter((a) => !mine.includes(a))];
  const owner = mine.map((a) => a.id);
  const pacing = (params.pace || 1) * (variant === "B" ? 1.15 : 1);
  const music = params.music ? myMusic : undefined;       // silent, unless the owner ticked a track for this post
  const shape = (a: ContentAsset, w: number, h: number) => (a.w && a.h ? Math.max(w / a.w, h / a.h) : 1);                 // how much a file has to be enlarged to fill an area
  if (plat.kind === "image") {
    // a real photo that shows what the headline says, of a similar shape (less cropping); a moment of a clip when no photo shows it
    const tall = plat.h > plat.w * 1.5, wide = plat.w > plat.h, ratio = wide ? (plat.w * 0.55) / plat.h : plat.w / (plat.h * (tall ? 0.6 : 0.62)), seen = new Set((bar.seen ?? []).map((x) => x.id));
    const moment = (a: ContentAsset) => (a.kind === "video" ? [...partsOf(a, 0)].sort((x, y) => fitScenes(tx.hookId, y.scenes) * 4 + y.open - fitScenes(tx.hookId, x.scenes) * 4 - x.open)[0] : undefined), shows = (a: ContentAsset) => { const m = moment(a); return m ? fitScenes(tx.hookId, m.scenes) : fit(tx.hookId, a); };
    const cost = (a: ContentAsset) => (owner.includes(a.id) ? 0 : 200) + (a.kind === "video" ? 20 : 0) + (3 - shows(a)) * 14 + (a.sight ? (3 - a.sight.open) * 4 : 0) + (a.w && a.h ? Math.abs(Math.log(a.w / a.h / ratio)) * 3 : 2) + (a.quality.level === "warn" ? 1 : 0) + (bar.soft.has(a.id) ? 9 : 0) + (seen.has(a.id) ? 12 : 0) + (!owner.length && justUsed(a, day.date) ? 6 : 0) + Math.max(0, shape(a, plat.w, plat.h * 0.6) - 1.2) * 3;
    // first what goes with the words and has not opened another post here; then what goes with the words (it is held back then); never a picture of something else while one fits
    const goes = pool.filter((a) => owner.includes(a.id) || (shows(a) >= GOES && a.sight?.open !== 0)), near = pool.filter((a) => owner.includes(a.id) || shows(a) > 0), open = goes.filter((a) => !bar.hard.has(a.id)), from = open.length ? open : goes.length ? goes : near.length ? near : pool;
    const ranked = [...from].sort((a, b) => cost(a) - cost(b) || from.indexOf(a) - from.indexOf(b));
    // the photos good enough to choose from: as good as the best one; every platform takes another of them
    // among the owner's picks, too, the photo has to show what the headline talks about, as long as one of the photos does
    const right = (a: ContentAsset) => a.kind === "image" && owner.includes(a.id) && shows(a) >= GOES, apt = ranked.some(right), good = ranked.filter((a) => (apt ? right(a) : cost(a) - cost(ranked[0]) < (owner.length ? 90 : 5))), seat = (IMAGE_SEAT[platform] ?? 0) + (variant === "B" ? 1 : 0) + (params.hookSkip ?? 0) + (owner.length || good.length < 3 ? 0 : dayNo(day.date)), pick = good.length ? good[seat % good.length] : undefined;
    const list = (soft ? SOFT : LAYOUTS)[platform] ?? ["panel"]; let look = list[(dayNo(day.date) + (variant === "B" ? 1 : 0) + (params.words ?? 0)) % list.length];
    if (look === "photo" && (!pick || shape(pick, plat.w, plat.h) > (soft ? 1.55 : 1.45) || framed({ w: plat.w, h: plat.h, params }, pick))) look = "panel";      // too small or too wide for a full picture
    // the numbers on a picture are those it can carry: no burn time on a photo of boxes
    const sees = pick ? moment(pick)?.scenes ?? scenesOf(pick) : [], carry = tx.statements.map((x, i) => ({ x, n: pick ? fitScenes(tx.about[i], sees) : GOES })), good2 = carry.filter((y) => y.n >= GOES), facts = (good2.length > 1 ? good2 : [...good2, ...carry.filter((y) => y.n === 1)]).slice(0, 3).map((y) => y.x);
    const still = pick?.kind === "image", m = pick && !still ? moment(pick) : undefined;
    const slot: EditSlot = { role: "hook", assetId: pick?.id, start: m ? +Math.min((m.from + m.to) / 2, (pick!.duration ?? 2) - 0.2).toFixed(2) : 0, dur: 0, still: true, about: tx.hookId, text: [tx.hook], kicker, facts, layout: look, ...(tall ? { cta: tx.reply } : {}) };
    return { platform, variant, w: plat.w, h: plat.h, kind: "image", slots: [slot], lang, seconds: 0, params, ...as };
  }
  const total = videoSeconds(platform, day.seconds), landscape = plat.w > plat.h, clean = (landscape ? STYLE.shotLandscape : STYLE.shotVertical) / pacing, maxShot = landscape ? STYLE.maxShotLandscape : STYLE.maxShotVertical;
  const said = Math.min(maxShot, Math.max(STYLE.minTextHold, ((params.cardSec ?? STYLE.cardSec) + (landscape ? 0.6 : 0)) / Math.min(1.25, pacing))), middle = Math.max(STYLE.minShot, total - STYLE.hookSec - STYLE.endSec);
  // the beats after the opening: a statement on the panel, then a clean shot, as many as fit; the last beat is a statement
  // an answer is only given when a picture shows it: no burn time over a stack of boxes
  const can = (id: string) => pool.reduce((m, a) => Math.max(m, ...partsOf(a, 0).map((p) => fitScenes(id, p.scenes))), 0), order = (id: string) => { const i = params.say?.indexOf(id) ?? -1; return i < 0 ? 50 : i; }, lines = tx.statements.map((text, i) => ({ text, id: tx.about[i] })).map((x, i) => ({ ...x, i })).sort((a, b) => order(a.id) - order(b.id) || a.i - b.i);
  const fitting = lines.filter((x) => can(x.id) >= GOES), beats: { text: string[]; dur: number; id?: string }[] = []; let left = middle; const say = fitting.length ? [...fitting] : lines.filter((x) => can(x.id) > 0).length ? lines.filter((x) => can(x.id) > 0) : lines.slice(0, 2);
  const maxBeats = params.maxSlots ? Math.max(1, params.maxSlots - 2) : 99;
  while (left > STYLE.minShot * 0.9 && beats.length < maxBeats) {
    const talk = say.length > 0 && (beats.length % 2 === 0 || left < clean * 1.2 + said * 0.5), d = Math.min(talk ? said : clean, left); if (d < (talk ? STYLE.minTextHold : STYLE.minShot)) break;
    const next = talk ? say.shift()! : undefined; beats.push({ text: next?.text ?? [], dur: +d.toFixed(2), id: next?.id }); left -= d;
  }
  const pk = new Picker(pool, owner, bar.seen), slots: EditSlot[] = [], panels = params.cards !== false, byId = new Map(pool.map((a) => [a.id, a])), wideIn = (id?: string) => { const a = id ? byId.get(id) : undefined; return !!a && !landscape && framed({ w: plat.w, h: plat.h, params }, a); };
  const apart = (id?: string) => { const a = id ? byId.get(id) : undefined; return soft && landscape ? !!a?.w && !!a.h && a.w / a.h < 1.2 : wideIn(id); };      // covers only a part of the frame: too wide for a tall video, or too tall for a wide one
  // the owner's opening shot opens both versions; otherwise version B opens on a different shot
  const hookSkip = fp?.first && owner[0] === fp.first ? 0 : variant === "B" ? 1 : params.hookSkip ?? 0;
  // the first picture: it shows what the headline says; one that has not opened another post here; only when there is none, one that did (it is held back then)
  const says: Want = (sc) => fitScenes(tx.hookId, sc), own = !!fp?.first && owner[0] === fp.first, skips = [...new Set([hookSkip, 0])]; let hook: Choice | null = null;
  if (own) hook = pk.take(says, STYLE.hookSec);
  for (const min of [GOES, 1, 0]) for (const level of ["fresh", "new", "any"] as const) for (const skip of skips) hook ??= pk.take(says, STYLE.hookSec, { opens: true, min, skip, only: level === "any" ? undefined : (a) => !bar.hard.has(a.id) && !(level === "fresh" && bar.soft.has(a.id)) });
  slots.push({ role: "hook", assetId: hook?.asset.id, start: hook?.start ?? 0, dur: hook?.dur ?? STYLE.hookSec, still: hook?.still, about: tx.hookId, text: [tx.hook, kicker], panel: !hook || wideIn(hook.asset.id) || undefined });
  // a shot without words shows more of the same subject, else something of the topic; never an empty room while there is anything else
  const topic = scenesFor(angle.body), proof = scenesFor(angle.proof), more = (last: boolean): Want => (sc) => (!worth(sc) ? 0 : says(sc) >= GOES ? (variant === "B" ? 2 : 3) : sc.some((x) => (last ? proof : topic).has(x)) ? (variant === "B" ? 3 : 2) : 1);
  beats.forEach((bt, i) => {
    const last = i === beats.length - 1 && beats.length > 1, answer = bt.id ? pk.take((sc) => fitScenes(bt.id!, sc), bt.dur, { min: fitting.length ? GOES : 1 }) : null, p = answer ?? pk.take(more(last), bt.dur, { min: 1 }) ?? pk.take(more(last), bt.dur); if (!p) return;   // out of footage: the video gets shorter rather than repeating
    const text = answer || !bt.id || !fitting.length ? bt.text : [], id = text.length ? bt.id : undefined;                                                   // nothing left that shows this answer: the shot goes without words
    const prev = slots[slots.length - 1], carry = !text.length && apart(p.asset.id) && prev.panel && prev.role !== "hook" ? prev.text : null;                // a shot that leaves a part of the frame dark and has no words of its own keeps the last answer there
    slots.push({ role: last ? "proof" : "body", assetId: p.asset.id, start: p.start, dur: p.dur, still: p.still, text: carry ?? text, ...(id ? { about: id } : {}), panel: (panels && text.length > 0) || !!carry || undefined });
  });
  const lastShot = slots[slots.length - 1]; if (slots.length > 2) lastShot.role = "proof";
  // the ending shows the product once more, as a still, above the website
  const back = [...slots].reverse().map((x) => x.assetId).filter((x): x is string => !!x), faces: Scene[] = ["charcoal", "glow", "ash"], face = [...pool].filter((a) => a.kind === "image" && scenesOf(a).some((x) => faces.includes(x)) && a.id !== lastShot.assetId).sort((a, b) => Number(back.includes(a.id)) - Number(back.includes(b.id)) || (b.sight?.open ?? 2) - (a.sight?.open ?? 2) || Math.min(...scenesOf(a).map((x) => (faces.indexOf(x) + 4) % 4)) - Math.min(...scenesOf(b).map((x) => (faces.indexOf(x) + 4) % 4)))[0] ?? (hook ? hook.asset : undefined);
  slots.push({ role: "end", assetId: face?.id, start: face?.kind === "video" ? +Math.max(0, Math.min((hook?.start ?? 0) + (hook?.dur ?? 0) / 2, (face.duration ?? 1) - 0.3)).toFixed(2) : 0, dur: STYLE.endSec, still: true, text: [tx.ask, tx.site] });
  fillToMin(slots, plat.secMin, maxShot, byId);
  if (soft) for (const s of slots) if (s.role !== "end" && apart(s.assetId)) s.melt = true;
  return { platform, variant, w: plat.w, h: plat.h, kind: "video", slots, musicId: music?.id, lang, seconds: +slots.reduce((s, x) => s + x.dur, 0).toFixed(2), params, ...as };
}
/** When the library runs out before the platform's minimum length, the cut is stretched where it costs nothing: shots with words first
 *  (more time to read), then photos, then the ending. A clip is never stretched past its own length; if it is still short, the review says so. */
export function fillToMin(slots: EditSlot[], secMin: number | undefined, maxShot: number, files: Map<string, ContentAsset> = new Map()) {
  if (!secMin) return;
  const total = () => slots.reduce((a, x) => a + x.dur, 0), room = (s: EditSlot, cap: number) => { const a = s.assetId ? files.get(s.assetId) : undefined, used = slots.filter((x) => x !== s && x.assetId === s.assetId && x.start > s.start).map((x) => x.start - 0.1); return s.still || !a ? cap : Math.min(cap, (a.duration ?? 0) - s.start - 0.1, ...used.map((u) => u - s.start)); };
  const groups: [(s: EditSlot) => boolean, number][] = [[(s) => !!s.panel && s.role !== "end" && s.role !== "hook", Math.min(maxShot, STYLE.maxCardSec)], [(s) => (s.role === "body" || s.role === "proof") && !!s.still, maxShot], [(s) => s.role === "end", STYLE.maxEndSec]];
  for (const [pick, cap] of groups) {
    const group = slots.filter(pick);
    for (let i = 0; i < 60 && total() < secMin + 0.1; i++) {
      const open = group.filter((s) => s.dur < room(s, cap) - 0.01); if (!open.length) break;
      const each = (secMin + 0.1 - total()) / open.length; for (const s of open) s.dur = +Math.min(room(s, cap), s.dur + Math.max(0.05, each)).toFixed(2);
    }
  }
}
type DayFields = Pick<ContentDay, "line" | "angle" | "screenLang" | "seconds" | "params" | "date"> & { footage?: ContentDay["footage"] };

/** Applies the owner's change request where it can be turned into an edit. Returns what was understood and what was not. */
export function applyFeedback(params: EditParams, text: string): { params: EditParams; understood: string[]; notUnderstood: boolean } {
  const t = text.toLowerCase(), p = { ...params }, u: string[] = [];
  if (/\b(shorter|faster|quicker|tighter|lebih cepat|lebih pendek)\b/.test(t)) { p.pace = +(p.pace * 1.2).toFixed(2); u.push("faster cuts"); }
  if (/\b(longer|slower|calmer|lebih lambat|lebih panjang)\b/.test(t)) { p.pace = +(p.pace / 1.2).toFixed(2); u.push("slower cuts"); }
  if (/\b(brighter|too dark|lebih terang|gelap)\b/.test(t)) { p.brightness = Math.min(0.12, p.brightness + 0.05); u.push("brighter"); }
  if (/\b(darker|too bright|lebih gelap|terlalu terang)\b/.test(t)) { p.brightness = Math.max(-0.12, p.brightness - 0.05); u.push("darker"); }
  if (/\b(bigger|larger) text|text (bigger|larger)|teks lebih besar\b/.test(t)) { p.textScale = Math.min(1.3, +(p.textScale + 0.1).toFixed(2)); u.push("bigger text"); }
  if (/\b(smaller|less) text|text smaller|teks lebih kecil\b/.test(t)) { p.textScale = Math.max(0.8, +(p.textScale - 0.1).toFixed(2)); u.push("smaller text"); }
  if (/\bno music|without music|tanpa musik|natural sound|suara asli\b/.test(t)) { p.music = false; u.push("no music, silent"); }
  if (/\b(add|with|use) music|pakai musik\b/.test(t)) { p.music = true; u.push("with the music you tick for it in the Library"); }
  if (/\b(other|different|another|new) (hook|opening|first shot)|ganti (pembuka|hook)\b/.test(t)) { p.hookSkip = (p.hookSkip ?? 0) + 1; u.push("different opening shot"); }
  if (/\b(fewer shots|less cuts|fewer cuts|lebih sedikit potongan)\b/.test(t)) { p.maxSlots = 5; u.push("fewer shots"); }
  if (/\b(bigger|larger) (video|footage|picture|frame)|zoom( in)?|fill the screen|full ?screen|crop (it )?(in|to)|(video|gambar) (lebih besar|terlalu kecil)|(video|footage|picture|layout) (is )?too small\b/.test(t)) { p.frame = "fill"; u.push("footage fills the screen (cropped)"); }
  if (/\b(whole|full|entire) (frame|picture|shot)|don'?t crop|no crop|jangan dipotong\b/.test(t)) { p.frame = "framed"; u.push("footage shown whole, nothing cut off"); }
  if (/\b(text (scenes?|cards?|only)|scenes? of text|text before|slower text|text too fast|can'?t read|cannot (be )?read|teks terlalu cepat)\b/.test(t)) { p.cards = true; p.cardSec = Math.min(STYLE.maxCardSec, +(Math.max(STYLE.cardSec, p.cardSec ?? STYLE.cardSec) + 0.4).toFixed(1)); u.push(`words on the panel, ${p.cardSec} s each`); }
  if (/\bno text (scenes?|cards?)|text on (the )?(video|footage)|tanpa (layar|adegan) teks\b/.test(t)) { p.cards = false; u.push("words on the footage, no panel"); }
  if (/\b(other|different|another|new|change( the)?) (words?|text|headline|title|question|sentence)|(ganti|ubah) (teks|kata|judul|kalimat|pertanyaan)\b/.test(t)) { p.words = (p.words ?? 0) + 1; u.push("another opening line"); }
  if (/\b(other|different|another|new) (photo|picture|image)|ganti (foto|gambar)\b/.test(t)) { p.hookSkip = (p.hookSkip ?? 0) + 1; u.push("another photo"); }
  if (/\b(black|dark|hard|plain|solid) (box|panel|bar)|box(ed)? (look|style)|kotak hitam\b/.test(t)) { const no = /\b(no|not|without|remove|instead of|replace|tanpa|hapus|less|hate)\b/.test(t) || /gradient|gradasi|melt|soft/.test(t); p.look = no ? "soft" : "box"; u.push(no ? "no box: the words stand on the picture" : "words on a plain dark box"); }
  else if (/\b(gradient|gradasi|soft (look|style|edges?|transitions?)|full (image|photo)s?|(text|words) (on|over)(lay)?( the)? (image|photo|picture))\b/.test(t)) { p.look = "soft"; u.push("full pictures with a soft shade under the words"); }
  else if (/\bhard cuts?|no (cross ?)?fades?\b/.test(t)) { p.look = "box"; u.push("hard cuts, words on a plain dark box"); }
  if (/\b(no|without) colou?r (fix|correction|change)|original colou?rs?|warna asli\b/.test(t)) { p.glow = false; u.push("colours as the camera saw them"); }
  return { params: p, understood: u, notUnderstood: u.length === 0 };
}
