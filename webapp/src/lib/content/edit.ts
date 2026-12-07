/** Editor rules, pure: turns the day's brief and the owner's footage into an edit plan per platform (which shot, from where, how long, which words).
 *  House style, so the result looks edited by a person and not generated: real footage only, hard cuts, a hook in the first 2 seconds, shots of about
 *  1.5 to 2.5 seconds on vertical video, at most two short lines of text held long enough to read, text inside each platform's safe zone, one brand
 *  typeface, natural colour, levelled loudness, and a short end card. Nothing here draws or invents footage. */
import type { Product } from "../types";
import { platformById, type LangId, type PlatformId } from "../agents/content";
import { usable } from "./assets";
import { ownerOrder, whyNotUsable } from "./pick";
import { angleById, angleTexts } from "./plan";
import type { ContentAsset, ContentDay, EditParams, EditPlan, EditSlot, ShotType } from "./types";

export const STYLE = { cardSec: 1.9, hookSec: 2.0, endSec: 2.5, shotVertical: 1.9, shotLandscape: 2.6, minShot: 1.0, maxShotVertical: 3.0, maxShotLandscape: 4.5, maxLines: 2, cardLines: 3, maxCardSec: 3.0, maxEndSec: 3.5, maxWords: 9, minTextHold: 1.2, skipStart: 0.4, lufs: -14 };
export const DEFAULT_SECONDS: Partial<Record<PlatformId, number>> = { "yt-video": 30, "yt-short": 20 };
export const videoSeconds = (platform: PlatformId, wanted: number) => { const p = platformById(platform); return Math.min(p.secMax ?? 60, Math.max(p.secMin ?? 5, DEFAULT_SECONDS[platform] ?? wanted)); };

interface Choice { asset: ContentAsset; start: number; dur: number; still: boolean }
/** Next use of a clip: a different part of it each time it appears, so no frame is shown twice. Stills are used once per video. */
class Picker {
  private usedAt = new Map<string, number>(); private uses = new Map<string, number>(); private stills = new Set<string>(); private last = "";
  /** owner: the owner's picks in their order. They come before anything else, in that order, whatever the shot type. */
  constructor(private pool: ContentAsset[], private owner: string[] = []) {}
  take(shots: ShotType[], dur: number, skip = 0): Choice | null {
    const fits = (a: ContentAsset) => shots.includes(a.shot), n = (a: ContentAsset) => this.uses.get(a.id) ?? 0, mine = (a: ContentAsset) => this.owner.indexOf(a.id);
    // the owner's picks first, in their order, the least used first (so each pick appears before any repeats); then the library:
    // wanted shot types first; among them the least used so far; never the clip that was just on screen while another one fits
    const rank = (a: ContentAsset) => (mine(a) >= 0 ? n(a) * 100 + mine(a) : 10000 + (fits(a) ? 0 : 100) + n(a) * 10) + (a.id === this.last ? 20000 : 0);     // a different clip, even of another shot type, beats a jump cut within the same clip
    const order = [...this.pool].sort((a, b) => rank(a) - rank(b) || this.pool.indexOf(a) - this.pool.indexOf(b));
    let seen = 0;
    for (const a of order) {
      let pick: Choice | null = null;
      if (a.kind === "image") { if (this.stills.has(a.id)) continue; if (seen++ < skip) continue; this.stills.add(a.id); pick = { asset: a, start: 0, dur, still: true }; }
      else {
        const at = this.usedAt.get(a.id) ?? Math.min(STYLE.skipStart, Math.max(0, (a.duration ?? 0) - dur - 0.1)); const left = (a.duration ?? 0) - at - 0.1;
        if (left < STYLE.minShot) continue; if (seen++ < skip) continue;
        const d = Math.min(dur, left); this.usedAt.set(a.id, at + d + 0.2); pick = { asset: a, start: +at.toFixed(2), dur: +d.toFixed(2), still: false };
      }
      this.uses.set(a.id, n(a) + 1); this.last = a.id; return pick;
    }
    return null;
  }
}

/** One edit plan for one platform. Variant B opens on a different shot, cuts a little faster and changes the order of the middle shots. */
export function planEdit(day: DayFields, product: Product, platform: PlatformId, variant: "A" | "B", library: ContentAsset[], params: EditParams = day.params): EditPlan {
  const plat = platformById(platform), angle = angleById(day.angle)!, lang: LangId = day.screenLang, tx = angleTexts(day.angle, product, lang);
  const avoid = new Set(params.avoid ?? []), all = usable(library, { line: day.line, today: day.date }).filter((a) => a.kind !== "music");
  // footage the owner chose: used as chosen (never swapped for "avoid"), in the owner's order with the opening shot first
  const fp = day.footage, picked = fp ? ownerOrder(fp).map((id) => library.find((a) => a.id === id)).filter((a): a is ContentAsset => !!a && !whyNotUsable(a)) : [];
  const mine = picked.filter((a) => a.kind !== "music"), myMusic = picked.find((a) => a.kind === "music");
  const libPool = all.filter((a) => !avoid.has(a.id)).length >= 2 ? all.filter((a) => !avoid.has(a.id)) : all;          // avoid flagged footage only while enough is left
  const pool = !fp ? libPool : fp.mode === "only" ? mine : [...mine, ...libPool.filter((a) => !mine.includes(a))];
  const owner = mine.map((a) => a.id);
  const pacing = (params.pace || 1) * (variant === "B" ? 1.15 : 1);
  const music = !params.music ? undefined : myMusic ?? (fp?.mode === "only" && picked.length ? undefined : usable(library, { line: day.line, kind: "music" })[variant === "B" ? 1 : 0] ?? usable(library, { line: day.line, kind: "music" })[0]);
  if (plat.kind === "image") {
    // a real photo first, of a fitting shot type and a similar shape (less cropping); a frame from a clip only when there is no photo
    const shots = [...angle.hook, ...angle.body], ratio = plat.w / plat.h;
    const cost = (a: ContentAsset) => (owner.includes(a.id) ? 0 : 100) + (a.kind === "video" ? 20 : 0) + (shots.includes(a.shot) ? 0 : 6) + (a.w && a.h ? Math.abs(Math.log(a.w / a.h / ratio)) * 4 : 2) + (a.quality.level === "warn" ? 1 : 0);
    const ranked = [...pool].sort((a, b) => cost(a) - cost(b) || pool.indexOf(a) - pool.indexOf(b)), pick = ranked[variant === "B" && ranked.length > 1 ? 1 : 0];
    const p = pick ? { asset: pick, still: pick.kind === "image" } : null;
    const slot: EditSlot = { role: "hook", assetId: p?.asset.id, start: p && !p.still ? +Math.min((p.asset.duration ?? 2) / 2, (p.asset.duration ?? 2) - 0.2).toFixed(2) : 0, dur: 0, still: true, text: [tx.hook[0], tx.body[0][0], tx.end[1]] };
    void p;
    return { platform, variant, w: plat.w, h: plat.h, kind: "image", slots: [slot], lang, seconds: 0, params };
  }
  const total = videoSeconds(platform, day.seconds), landscape = plat.w > plat.h, shot = (landscape ? STYLE.shotLandscape : STYLE.shotVertical) / pacing;
  const middle = Math.max(STYLE.minShot, total - STYLE.hookSec - STYLE.endSec);
  let n = Math.max(1, Math.round(middle / shot)); if (params.maxSlots) n = Math.min(n, Math.max(1, params.maxSlots - 2));
  const pk = new Picker(pool, owner), slots: EditSlot[] = [];
  // the owner's opening shot opens both versions; otherwise version B opens on a different shot
  const hookSkip = fp?.first && owner[0] === fp.first ? 0 : variant === "B" ? 1 : params.hookSkip ?? 0;
  const hook = pk.take(angle.hook, STYLE.hookSec, hookSkip) ?? pk.take(angle.hook, STYLE.hookSec);
  slots.push({ role: "hook", assetId: hook?.asset.id, start: hook?.start ?? 0, dur: hook?.dur ?? STYLE.hookSec, still: hook?.still, text: tx.hook });
  const bodyShots = variant === "B" && !owner.length ? [...angle.body].reverse() : angle.body;
  for (let i = 0; i < n; i++) {
    const last = i === n - 1 && n > 1, d = +(middle / n).toFixed(2);
    const p = pk.take(last ? angle.proof : bodyShots, d) ?? pk.take([...angle.proof, ...angle.body], d);
    if (!p) break;                                                                         // out of footage: the video gets shorter rather than repeating
    // words only where they help: the first middle shot, every second one after it while there is something new to say, and the proof. Other shots stay clean.
    const say = last ? tx.proof : i % 2 === 0 && i / 2 < tx.body.length ? tx.body[i / 2] : [];
    slots.push({ role: last ? "proof" : "body", assetId: p.asset.id, start: p.start, dur: p.dur, still: p.still, text: say });
  }
  const lastShot = slots[slots.length - 1]; if (slots.length > 2 && lastShot.role !== "proof") { lastShot.role = "proof"; lastShot.text = tx.proof; }
  if (params.cards !== false) withCards(slots, params.cardSec ?? STYLE.cardSec, plat.secMax);
  slots.push({ role: "end", start: 0, dur: STYLE.endSec, text: tx.end });
  fillToMin(slots, plat.secMin, plat.w > plat.h ? STYLE.maxShotLandscape : STYLE.maxShotVertical);
  return { platform, variant, w: plat.w, h: plat.h, kind: "video", slots, musicId: music?.id, lang, seconds: +slots.reduce((s, x) => s + x.dur, 0).toFixed(2), params };
}
/** Text scenes: the words of each middle shot move onto a short full-screen scene right before it, so they can be read and the footage stays clean.
 *  The hook keeps its words on the footage (the first second must show the product). If the video would run past the platform's limit,
 *  the last scenes are dropped and their words go back onto the footage. */
export function withCards(slots: EditSlot[], cardSec: number, secMax?: number) {
  for (let i = slots.length - 1; i >= 1; i--) {
    const s = slots[i]; if ((s.role === "body" || s.role === "proof") && s.text.length) { slots.splice(i, 0, { role: "card", start: 0, dur: cardSec, text: s.text }); s.text = []; }
  }
  const total = () => slots.reduce((a, x) => a + x.dur, 0) + STYLE.endSec;
  while (secMax && total() > secMax) {
    // first a shot without words (keeping at least two shots after the hook), then the last text scene
    const footage = slots.filter((x) => x.role === "body" || x.role === "proof").length;
    const quiet = slots.map((x, i) => (x.role === "body" && !x.text.length && slots[i - 1]?.role !== "card" ? i : -1)).filter((i) => i > 0).pop();
    if (quiet !== undefined && footage > 2) { slots.splice(quiet, 1); continue; }
    const i = slots.map((x) => x.role).lastIndexOf("card"); if (i < 0) break;
    slots[i + 1].text = slots[i].text; slots.splice(i, 1);
  }
}
/** When the library runs out before the platform's minimum length, the cut is stretched where it costs nothing: text scenes first
 *  (more time to read), then photos, then the end card. Clips keep their length; if it is still short, the review says so. */
export function fillToMin(slots: EditSlot[], secMin: number | undefined, maxShot: number) {
  if (!secMin) return;
  const total = () => slots.reduce((a, x) => a + x.dur, 0);
  const room: [(s: EditSlot) => boolean, number][] = [
    [(s) => s.role === "card", STYLE.maxCardSec],
    [(s) => (s.role === "body" || s.role === "proof") && !!s.still, maxShot],
    [(s) => s.role === "end", STYLE.maxEndSec],
  ];
  for (const [pick, cap] of room) {
    const group = slots.filter(pick);
    while (total() < secMin + 0.1 && group.some((s) => s.dur < cap - 0.001)) {
      const open = group.filter((s) => s.dur < cap - 0.001), each = (secMin + 0.1 - total()) / open.length;
      for (const s of open) s.dur = +Math.min(cap, s.dur + Math.max(0.05, each)).toFixed(2);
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
  if (/\bno music|without music|tanpa musik|natural sound|suara asli\b/.test(t)) { p.music = false; u.push("no music, natural sound"); }
  if (/\b(add|with|use) music|pakai musik\b/.test(t)) { p.music = true; u.push("with music"); }
  if (/\b(other|different|another|new) (hook|opening|first shot)|ganti (pembuka|hook)\b/.test(t)) { p.hookSkip = (p.hookSkip ?? 0) + 1; u.push("different opening shot"); }
  if (/\b(fewer shots|less cuts|fewer cuts|lebih sedikit potongan)\b/.test(t)) { p.maxSlots = 5; u.push("fewer shots"); }
  if (/\b(bigger|larger) (video|footage|picture|frame)|zoom( in)?|fill the screen|full ?screen|crop (it )?(in|to)|(video|gambar) (lebih besar|terlalu kecil)|(video|footage|picture|layout) (is )?too small\b/.test(t)) { p.frame = "fill"; u.push("footage fills the screen (cropped)"); }
  if (/\b(whole|full|entire) (frame|picture|shot)|don'?t crop|no crop|jangan dipotong\b/.test(t)) { p.frame = "framed"; u.push("footage shown whole, on a blurred background"); }
  if (/\b(text (scenes?|cards?|only)|scenes? of text|text before|slower text|text too fast|can'?t read|cannot (be )?read|teks terlalu cepat)\b/.test(t)) { p.cards = true; p.cardSec = Math.min(3, +((p.cardSec ?? STYLE.cardSec) + 0.4).toFixed(1)); u.push(`text on its own scenes, ${p.cardSec} s each`); }
  if (/\bno text (scenes?|cards?)|text on (the )?(video|footage)|tanpa (layar|adegan) teks\b/.test(t)) { p.cards = false; u.push("text on the footage, no text scenes"); }
  return { params: p, understood: u, notUnderstood: u.length === 0 };
}
