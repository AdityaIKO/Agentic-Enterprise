/** Editor rules, pure: turns the day's brief and the owner's footage into an edit plan per platform (which shot, from where, how long, which words).
 *  House style: real footage only, a buyer's question in the first 2 seconds, then the answer over the running footage, a clean shot
 *  in between, one picture melting into the next (box look: hard cuts, words on a panel), natural colour, levelled loudness, and an ending with the website. Pictures of one day use different photos and layouts per platform. */
import type { Product } from "../types";
import { platformById, type LangId, type PlatformId } from "../agents/content";
import { justUsed, usable } from "./assets";
import { ownerOrder, whyNotUsable } from "./pick";
import { angleById } from "./plan";
import { dayTexts, showsFor } from "./copy";
import type { ContentAsset, ContentDay, EditParams, EditPlan, EditSlot, ShotType } from "./types";

export const STYLE = { cardSec: 2.6, hookSec: 2.0, endSec: 2.5, shotVertical: 1.8, shotLandscape: 2.6, minShot: 1.0, maxShotVertical: 3.6, maxShotLandscape: 4.8, maxCardSec: 3.6, maxEndSec: 3.5, maxWords: 9, minTextHold: 1.6, minText: 26, skipStart: 0.4, lufs: -14, minContrast: 4.5, maxEnlarge: 1.7, meltFrames: 14 };
export const DEFAULT_SECONDS: Partial<Record<PlatformId, number>> = { "yt-video": 30, "yt-short": 20 };
export const videoSeconds = (platform: PlatformId, wanted: number) => { const p = platformById(platform); return Math.min(p.secMax ?? 60, Math.max(p.secMin ?? 5, DEFAULT_SECONDS[platform] ?? wanted)); };

interface Choice { asset: ContentAsset; start: number; dur: number; still: boolean }
/** Next use of a clip: a different part of it each time it appears, so no frame is shown twice. Stills are used once per video. */
class Picker {
  private usedAt = new Map<string, number>(); private uses = new Map<string, number>(); private stills = new Set<string>(); private last = "";
  /** owner: the owner's picks in their order. They come before anything else, in that order, whatever the shot type. */
  constructor(private pool: ContentAsset[], private owner: string[] = []) {}
  take(shots: ShotType[], dur: number, skip = 0, only?: (a: ContentAsset) => boolean): Choice | null {
    const fits = (a: ContentAsset) => shots.includes(a.shot), n = (a: ContentAsset) => this.uses.get(a.id) ?? 0, mine = (a: ContentAsset) => this.owner.indexOf(a.id);
    // the owner's picks first, in their order, the least used first (so each pick appears before any repeats); then the library:
    // wanted shot types first; among them the least used so far, a moving clip before a photo; never the clip that was just on screen while another one fits
    const rank = (a: ContentAsset) => (mine(a) >= 0 ? n(a) * 100 + mine(a) : 10000 + (fits(a) ? 0 : 100) + n(a) * 10 + (a.kind === "image" ? 5 : 0)) + (a.id === this.last ? 20000 : 0);     // a different clip, even of another shot type, beats a jump cut within the same clip
    const order = (only ? this.pool.filter(only) : [...this.pool]).sort((a, b) => rank(a) - rank(b) || this.pool.indexOf(a) - this.pool.indexOf(b));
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
export function planEdit(day: DayFields, product: Product, platform: PlatformId, variant: "A" | "B", library: ContentAsset[], params: EditParams = day.params, bar: { hard: Set<string>; soft: Set<string> } = { hard: new Set(), soft: new Set() } /* may not, and should not, open this post */): EditPlan {
  const soft = params.look !== "box", as = soft ? { look: "soft" as const } : {}, plat = platformById(platform), angle = angleById(day.angle)!, lang: LangId = day.screenLang, tx = dayTexts(day.angle, product, lang, day.date, params.words ?? 0);
  const avoid = new Set(params.avoid ?? []), all = usable(library, { line: day.line, today: day.date }).filter((a) => a.kind !== "music");
  // footage the owner chose: used as chosen (never swapped for "avoid"), in the owner's order with the opening shot first
  const fp = day.footage, picked = fp ? ownerOrder(fp).map((id) => library.find((a) => a.id === id)).filter((a): a is ContentAsset => !!a && !whyNotUsable(a)) : [];
  const mine = picked.filter((a) => a.kind !== "music"), myMusic = picked.find((a) => a.kind === "music");
  const libPool = all.filter((a) => !avoid.has(a.id)).length >= 2 ? all.filter((a) => !avoid.has(a.id)) : all;          // avoid flagged footage only while enough is left
  const pool = !fp ? libPool : fp.mode === "only" ? mine : [...mine, ...libPool.filter((a) => !mine.includes(a))];
  const owner = mine.map((a) => a.id);
  const pacing = (params.pace || 1) * (variant === "B" ? 1.15 : 1);
  const music = params.music ? myMusic : undefined;       // silent, unless the owner ticked a track for this post
  const shape = (a: ContentAsset, w: number, h: number) => (a.w && a.h ? Math.max(w / a.w, h / a.h) : 1);                 // how much a file has to be enlarged to fill an area
  if (plat.kind === "image") {
    // a real photo first, of a fitting shot type and a similar shape (less cropping); a frame from a clip only when there is no photo
    const fits = showsFor(tx.hookId), shots = pool.some((a) => fits.includes(a.shot)) ? fits : [...angle.hook, ...angle.body], tall = plat.h > plat.w * 1.5, wide = plat.w > plat.h, ratio = wide ? (plat.w * 0.55) / plat.h : plat.w / (plat.h * (tall ? 0.6 : 0.62));
    const cost = (a: ContentAsset) => (owner.includes(a.id) ? 0 : 100) + (a.kind === "video" ? 20 : 0) + (shots.includes(a.shot) ? 0 : 12) + (a.line === "all" && !fits.includes(a.shot) ? 6 : 0) + (a.w && a.h ? Math.abs(Math.log(a.w / a.h / ratio)) * 3 : 2) + (a.quality.level === "warn" ? 1 : 0) + (bar.soft.has(a.id) ? 9 : 0) + (!owner.length && justUsed(a, day.date) ? 6 : 0) + Math.max(0, shape(a, plat.w, plat.h * 0.6) - 1.2) * 3;
    // a picture that opened another post on this social media is not taken again, as long as one is left that goes with the words
    const goes = (a: ContentAsset) => owner.includes(a.id) || fits.includes(a.shot) || angle.hook.includes(a.shot) || a.shot === "product", open = pool.filter((a) => !bar.hard.has(a.id) && goes(a)), from = open.length ? open : pool;
    const ranked = [...from].sort((a, b) => cost(a) - cost(b) || from.indexOf(a) - from.indexOf(b));
    // the photos good enough to choose from: same kind and shot type as the best one; every platform takes another of them
    // among the owner's picks, too, the photo has to show what the headline talks about, as long as one of the photos does
    const shows = (a: ContentAsset) => a.kind === "image" && owner.includes(a.id) && fits.includes(a.shot), apt = ranked.some(shows), good = ranked.filter((a) => (apt ? shows(a) : cost(a) - cost(ranked[0]) < (owner.length ? 60 : 5))), seat = (IMAGE_SEAT[platform] ?? 0) + (variant === "B" ? 1 : 0) + (params.hookSkip ?? 0) + (owner.length || good.length < 3 ? 0 : dayNo(day.date)), pick = good.length ? good[seat % good.length] : undefined;
    const list = (soft ? SOFT : LAYOUTS)[platform] ?? ["panel"]; let look = list[(dayNo(day.date) + (variant === "B" ? 1 : 0) + (params.words ?? 0)) % list.length];
    if (look === "photo" && (!pick || shape(pick, plat.w, plat.h) > (soft ? 1.55 : 1.45) || framed({ w: plat.w, h: plat.h, params }, pick))) look = "panel";      // too small or too wide for a full picture
    const still = pick?.kind === "image";
    const slot: EditSlot = { role: "hook", assetId: pick?.id, start: pick && !still ? +Math.min((pick.duration ?? 2) / 2, (pick.duration ?? 2) - 0.2).toFixed(2) : 0, dur: 0, still: true, text: [tx.hook], kicker: tx.kicker, facts: tx.facts, layout: look, ...(tall ? { cta: tx.reply } : {}) };
    return { platform, variant, w: plat.w, h: plat.h, kind: "image", slots: [slot], lang, seconds: 0, params, ...as };
  }
  const total = videoSeconds(platform, day.seconds), landscape = plat.w > plat.h, clean = (landscape ? STYLE.shotLandscape : STYLE.shotVertical) / pacing, maxShot = landscape ? STYLE.maxShotLandscape : STYLE.maxShotVertical;
  const said = Math.min(maxShot, Math.max(STYLE.minTextHold, ((params.cardSec ?? STYLE.cardSec) + (landscape ? 0.6 : 0)) / Math.min(1.25, pacing))), middle = Math.max(STYLE.minShot, total - STYLE.hookSec - STYLE.endSec);
  // the beats after the opening: a statement on the panel, then a clean shot, as many as fit; the last beat is a statement
  const beats: { text: string[]; dur: number; shots?: ShotType[] }[] = []; let left = middle; const say = tx.statements.map((text, i) => ({ text, shots: showsFor(tx.about[i]) }));
  const maxBeats = params.maxSlots ? Math.max(1, params.maxSlots - 2) : 99;
  while (left > STYLE.minShot * 0.9 && beats.length < maxBeats) {
    const talk = say.length > 0 && (beats.length % 2 === 0 || left < clean * 1.2 + said * 0.5), d = Math.min(talk ? said : clean, left); if (d < (talk ? STYLE.minTextHold : STYLE.minShot)) break;
    const next = talk ? say.shift()! : undefined; beats.push({ text: next?.text ?? [], dur: +d.toFixed(2), shots: next?.shots }); left -= d;
  }
  const pk = new Picker(pool, owner), slots: EditSlot[] = [], panels = params.cards !== false, byId = new Map(pool.map((a) => [a.id, a])), wideIn = (id?: string) => { const a = id ? byId.get(id) : undefined; return !!a && !landscape && framed({ w: plat.w, h: plat.h, params }, a); };
  const apart = (id?: string) => { const a = id ? byId.get(id) : undefined; return soft && landscape ? !!a?.w && !!a.h && a.w / a.h < 1.2 : wideIn(id); };      // covers only a part of the frame: too wide for a tall video, or too tall for a wide one
  // the owner's opening shot opens both versions; otherwise version B opens on a different shot
  const hookSkip = fp?.first && owner[0] === fp.first ? 0 : variant === "B" ? 1 : params.hookSkip ?? 0;
  const open = pool.some((a) => showsFor(tx.hookId).includes(a.shot)) ? showsFor(tx.hookId) : angle.hook, own = !!fp?.first && owner[0] === fp.first, may = (soft: boolean) => (a: ContentAsset) => !bar.hard.has(a.id) && !(soft && bar.soft.has(a.id)) && (owner.includes(a.id) || open.includes(a.shot) || angle.hook.includes(a.shot) || a.shot === "product"),
    fresh = own || (!bar.hard.size && !bar.soft.size) ? null : pk.take(open, STYLE.hookSec, hookSkip, may(true)) ?? pk.take(open, STYLE.hookSec, 0, may(true)) ?? pk.take(open, STYLE.hookSec, hookSkip, may(false)) ?? pk.take(open, STYLE.hookSec, 0, may(false)), hook = fresh ?? pk.take(open, STYLE.hookSec, hookSkip) ?? pk.take(open, STYLE.hookSec);
  slots.push({ role: "hook", assetId: hook?.asset.id, start: hook?.start ?? 0, dur: hook?.dur ?? STYLE.hookSec, still: hook?.still, text: [tx.hook, tx.kicker], panel: !hook || wideIn(hook.asset.id) || undefined });
  const bodyShots = variant === "B" && !owner.length ? [...angle.body].reverse() : angle.body;
  beats.forEach((bt, i) => {
    const last = i === beats.length - 1 && beats.length > 1, want = bt.shots && pool.some((a) => bt.shots!.includes(a.shot)) ? bt.shots : last ? angle.proof : bodyShots, p = pk.take(want, bt.dur) ?? pk.take([...angle.proof, ...angle.body], bt.dur); if (!p) return;   // out of footage: the video gets shorter rather than repeating
    const prev = slots[slots.length - 1], carry = !bt.text.length && apart(p.asset.id) && prev.panel && prev.role !== "hook" ? prev.text : null;                // a shot that leaves a part of the frame dark and has no words of its own keeps the last answer there
    slots.push({ role: last ? "proof" : "body", assetId: p.asset.id, start: p.start, dur: p.dur, still: p.still, text: carry ?? bt.text, panel: (panels && bt.text.length > 0) || !!carry || undefined });
  });
  const lastShot = slots[slots.length - 1]; if (slots.length > 2) lastShot.role = "proof";
  // the ending shows the product once more, as a still, above the website
  const back = [...slots].reverse().map((x) => x.assetId).filter((x): x is string => !!x), faces = ["product", "ember", "burn-test"], face = [...pool].filter((a) => a.kind === "image" && faces.includes(a.shot) && a.id !== lastShot.assetId).sort((a, b) => Number(back.includes(a.id)) - Number(back.includes(b.id)) || faces.indexOf(a.shot) - faces.indexOf(b.shot))[0] ?? (hook ? hook.asset : undefined);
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
