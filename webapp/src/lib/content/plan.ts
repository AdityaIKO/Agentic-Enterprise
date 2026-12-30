/** Daily topic analysis and the content brief, pure. Picks one product line and one angle for the day and says why.
 *  Inputs are only what the app records: earlier content days and how the owner decided on them, post numbers read back from Meta,
 *  recent inquiries, the asset library and the owner's settings (seasons are the owner's own dates, editable). Nothing is fetched from the internet and there are no trend guesses. */
import type { Store } from "../types";
import { PLATFORMS, POSTED, type PlatformId } from "../agents/content";
import { LINES, lineById, lineProduct, type LineId } from "./lines";
import { usable } from "./assets";
import { closedNow, coverStock, freshWords } from "./covers";
import { hooksFor } from "./copy";
import { fit, GOES } from "./scenes";
import { performance } from "./learn";
import type { AngleId, ContentDay, ContentSettings, EditParams, ShotType } from "./types";

export interface Angle { id: AngleId; name: string; needs: { shots: ShotType[]; min: number }[]; hook: ShotType[]; body: ShotType[]; proof: ShotType[]; trust: boolean; what: string }
export const ANGLES: Angle[] = [
  { id: "close-up", name: "Product close-up", needs: [{ shots: ["product"], min: 2 }], hook: ["product", "ember"], body: ["product"], proof: ["packing", "lab", "product"], trust: false, what: "The charcoal up close: shape, size and finish." },
  { id: "burn", name: "Burn test", needs: [{ shots: ["ember", "burn-test"], min: 2 }, { shots: ["product"], min: 1 }], hook: ["ember", "burn-test"], body: ["burn-test", "ember", "product"], proof: ["burn-test", "lab"], trust: false, what: "Lighting and burning: glow, ash, how long it lasts." },
  { id: "process", name: "How it is made", needs: [{ shots: ["process"], min: 2 }, { shots: ["product"], min: 1 }], hook: ["process", "product"], body: ["process", "team"], proof: ["product", "lab"], trust: true, what: "Production steps from raw material to finished charcoal." },
  { id: "packing", name: "Packing and loading", needs: [{ shots: ["packing", "loading"], min: 2 }], hook: ["loading", "packing"], body: ["packing", "loading"], proof: ["loading", "packing"], trust: true, what: "Boxes, bags and container loading: proof you ship full containers." },
  { id: "quality", name: "Quality check", needs: [{ shots: ["lab"], min: 1 }, { shots: ["product"], min: 1 }], hook: ["lab", "product"], body: ["lab", "product"], proof: ["lab"], trust: true, what: "How each batch is checked before it ships." },
  { id: "question", name: "Buyer question", needs: [{ shots: ["product", "packing", "ember", "loading"], min: 1 }], hook: ["product", "ember", "packing"], body: ["product", "packing", "loading"], proof: ["packing", "loading", "product"], trust: false, what: "Answers the first questions a buyer asks: minimum order, port, ash, burn time." },
];
export const angleById = (id: string) => ANGLES.find((a) => a.id === id);

// ---------------------------------------------------------------- settings
export const DEFAULT_PLATFORMS: PlatformId[] = ["ig-reel", "ig-story-video", "ig-feed", "fb-reel", "fb-story-video", "fb-feed", "tiktok", "yt-short", "linkedin", "wa-status"];
// the owner's own buying windows (approximate; edit them): importers order ahead by production, rest, packing and the weeks at sea, so a window ends well before the feast
const SEASONS: ContentSettings["seasons"] = [
  { name: "Shisha stock-up before Ramadan 2027", lines: ["coconut"], from: "2026-12-07", to: "2027-01-17" },
  { name: "European BBQ season orders 2027", lines: ["halaban", "tamarind", "mixed", "sawdust"], from: "2027-01-04", to: "2027-05-31" },
];
/** The dates these seasons had before; settings that still hold them unchanged get the new ones. */
const WERE = ["2026-12-07|2027-03-07", "2027-02-01|2027-06-30"];
export function defaultContentSettings(): ContentSettings {
  return {
    on: true, perDay: 2, briefTime: "06:30", editTime: "07:00", seconds: 15, screenLang: "en", platforms: DEFAULT_PLATFORMS,
    // starting points in Jakarta time: midday in the Gulf and morning in Europe, while you are awake to post. Adjust them from your own results.
    postTimes: { "wa-status": "12:00", linkedin: "14:00", "ig-feed": "16:00", "ig-reel": "16:00", "fb-feed": "16:30", "yt-short": "17:00", tiktok: "19:00", "yt-thumb": "17:00", "yt-video": "17:00", "ig-story": "16:00", "fb-story": "16:30", "x-post": "15:00", "ig-story-video": "11:00", "fb-story-video": "11:30", "fb-reel": "17:30" },
    // the second post of the day: late afternoon and evening in the Gulf, afternoon in Europe
    secondTimes: { "ig-story-video": "18:00", "fb-story-video": "18:15", "wa-status": "18:30", linkedin: "19:00", "x-post": "19:30", "ig-story": "19:45", "fb-story": "19:50", "ig-reel": "20:00", "fb-feed": "20:30", "ig-feed": "21:00", "yt-thumb": "21:00", "yt-video": "21:00", "yt-short": "21:30", tiktok: "21:45", "fb-reel": "22:00" },
    lineLangs: { coconut: ["en", "ar", "tr"], "coconut-bbq": ["en", "tr", "ar"], sawdust: ["en", "ko"], halaban: ["en", "de"], tamarind: ["en", "de", "nl"], mixed: ["en", "nl"] },
    seasons: SEASONS,
  };
}
export function contentSettings(s: Pick<Store, "settings">): ContentSettings {
  const d = defaultContentSettings(), c = s.settings.content;
  return c ? { ...d, ...c, perDay: c.perDay ?? d.perDay, postTimes: { ...d.postTimes, ...c.postTimes }, secondTimes: { ...d.secondTimes, ...c.secondTimes },
    // settings saved before there was a second post and a Facebook reel: both are added once, afterwards the owner's own choice counts
    ...(c.perDay === undefined && c.platforms ? { platforms: [...new Set([...c.platforms, "fb-reel" as const, "fb-story-video" as const])] } : {}), lineLangs: { ...d.lineLangs, ...c.lineLangs }, ...(c.seasons ? { seasons: c.seasons.map((x) => { const i = WERE.indexOf(`${x.from}|${x.to}`); return i >= 0 && x.name === SEASONS[i].name ? { ...x, from: SEASONS[i].from, to: SEASONS[i].to } : x; }) } : {}) } : d;
}
export const DEFAULT_PARAMS: EditParams = { pace: 1, brightness: 0, textScale: 1, music: true, frame: "auto", cards: true, cardSec: 2.6 };

// ---------------------------------------------------------------- topic analysis
const DAY = 86400000;
const days = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / DAY);
const h32 = (t: string) => { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };

export interface Candidate { line: LineId; angle: AngleId; score: number; why: string[]; needs: { shot: ShotType; min: number; have: number }[] }
/** Every line and angle, scored, best first. Each score is a sum of plain reasons, so the brief can say why. */
export function analyseTopics(s: Store, date: string, cfg = contentSettings(s), slot = 1): Candidate[] {
  const hist = (s.contentDays ?? []).filter((d) => (d.date < date || (d.date === date && (d.slot ?? 1) < slot)) && d.status !== "skipped" && d.status !== "failed");
  const lib = s.contentAssets ?? [];
  const recentInq = s.inquiries.filter((i) => Date.parse(i.createdAt) >= Date.parse(date) - 14 * DAY && Date.parse(i.createdAt) < Date.parse(date) + DAY);
  const inqBy = (cat: string) => recentInq.filter((i) => i.parsed?.category === cat).length, maxInq = Math.max(1, ...["coconut", "sawdust", "hardwood"].map(inqBy));
  const trustRecent = hist.some((d) => days(date, d.date) <= 6 && angleById(d.angle)?.trust);
  const out: Candidate[] = [], closed = closedNow(s, date, cfg.platforms, slot), known = closedNow(s, date, cfg.platforms, slot, true);
  for (const line of LINES) {
    const lastLine = hist.filter((d) => d.line === line.id).map((d) => d.date).sort().pop();
    const sinceLine = lastLine ? days(date, lastLine) : 14;
    const lineWhy: string[] = []; let base = Math.min(sinceLine, 14) / 7;
    lineWhy.push(lastLine ? `${line.name} last featured ${sinceLine} day(s) ago` : `${line.name} not featured yet`);
    const season = cfg.seasons.find((x) => x.lines.includes(line.id) && date >= x.from && date <= x.to);
    if (season) { base += 1.5; lineWhy.push(`In your buying window: ${season.name}`); }
    const n = inqBy(line.category); if (n) { base += n / maxInq; lineWhy.push(`${n} inquiry(ies) for ${line.category} in the last 14 days`); }
    const mine = usable(lib, { line: line.id }).filter((a) => a.kind !== "music");
    if (!mine.length) { base -= 1; lineWhy.push("No usable photos or clips for this line yet"); }
    const lp = performance(s.contentDays ?? [], date, { line: line.id }, line.name); if (lp) { base += lp.score; lineWhy.push(`Results so far for ${lp.why}`); }
    for (const angle of ANGLES) {
      const why = [...lineWhy]; let score = base;
      const lastAngle = hist.filter((d) => d.angle === angle.id).map((d) => d.date).sort().pop(), sinceAngle = lastAngle ? days(date, lastAngle) : 10;
      score += Math.min(sinceAngle, 10) / 5; why.push(lastAngle ? `"${angle.name}" used ${sinceAngle} day(s) ago` : `"${angle.name}" not used yet`);
      const ap = performance(s.contentDays ?? [], date, { angle: angle.id }, `"${angle.name}"`); if (ap) { score += ap.score; why.push(`Results so far for ${ap.why}`); }
      if (angle.trust && !trustRecent) { score += 0.8; why.push("No trust content (production, packing, quality) in the last 7 days"); }
      const needs = angle.needs.flatMap((nd) => { const have = mine.filter((a) => nd.shots.includes(a.shot)).length; return [{ shot: nd.shots[0], min: nd.min, have }]; });
      const met = needs.filter((x) => x.have >= x.min).length;
      if (met === needs.length) { score += 1; why.push("Enough footage in the library"); } else if (met === 0) { score -= 1.5; why.push("Footage for this angle is missing"); } else why.push("Some footage for this angle is missing");
      const covers = mine.length ? coverStock(s, date, line.id, angle.id, cfg.platforms, closed) : 1; if (covers < 1) { score -= 6 * (1 - covers); why.push(covers ? "Few pictures that show it are free" : mine.some((a) => hooksFor(angle.id, lineProduct(line.id, s.products)).some((h) => fit(h, a) >= GOES)) ? "All its pictures have opened a post lately" : "No picture shows what its words say"); }
      else if (mine.length && coverStock(s, date, line.id, angle.id, cfg.platforms, known) < 1) { score -= 1.5; why.push("Its pictures have opened a post before; new ones come first"); }
      out.push({ line: line.id, angle: angle.id, score: +(score + h32(`${date}|${line.id}|${angle.id}`) * 0.05).toFixed(3), why, needs });
    }
  }
  return out.sort((a, b) => b.score - a.score);
}

// ---------------------------------------------------------------- the posts of a day
export const dayFor = (s: Pick<Store, "contentDays">, date: string, slot = 1) => (s.contentDays ?? []).find((d) => d.date === date && (d.slot ?? 1) === slot);
/** Every post of a day, the first one first. */
export const daysOn = (s: Pick<Store, "contentDays">, date: string) => (s.contentDays ?? []).filter((d) => d.date === date).sort((a, b) => (a.slot ?? 1) - (b.slot ?? 1));
/** The post the owner most likely means when no number is given: one that waits for an answer, else one still being made, else the first. */
export const dayNow = (s: Pick<Store, "contentDays">, date: string) => { const l = daysOn(s, date); return l.find((d) => d.status === "awaiting-owner") ?? l.find((d) => ["brief", "failed", "changes", "editing"].includes(d.status)) ?? l[0]; };

/** Footage the brief needs, counted against the library as it is now. */
export function needsNow(s: Store, d: Pick<ContentDay, "line" | "angle">): ContentDay["needs"] {
  const mine = usable(s.contentAssets ?? [], { line: d.line }).filter((a) => a.kind !== "music"), a = angleById(d.angle)!;
  return a.needs.map((nd) => ({ shot: nd.shots[0], min: nd.min, have: mine.filter((x) => nd.shots.includes(x.shot)).length }));
}

/** So many posts fit into a day without crowding one account. */
export const MAX_POSTS = 5;
const min = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3), clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
/** Times for a post on top of the plan: the first free place from half an hour from now, at least 90 minutes away from every other post in the same
 *  place. A platform without such a place before midnight is left out. */
export function extraTimes(s: Store, date: string, now: string, slot: number): ContentDay["platforms"] {
  const cfg = contentSettings(s), others = daysOn(s, date).filter((d) => (d.slot ?? 1) !== slot && d.status !== "skipped"), planned = Array.from({ length: cfg.perDay }, (_, i) => i + 1).filter((n) => n !== slot && !dayFor(s, date, n)).map((n) => (n > 1 ? cfg.secondTimes : cfg.postTimes)), from = Math.ceil((min(now) + 30) / 15) * 15;
  return cfg.platforms.flatMap((platform) => {
    const taken = [...others.map((d) => d.platforms.find((p) => p.platform === platform)?.time), ...planned.map((t) => t[platform])].filter((t): t is string => !!t).map(min);
    for (let m = from; m <= 23 * 60 + 45; m += 15) if (taken.every((t) => Math.abs(t - m) >= 90)) return [{ platform, time: clock(m) }]; return [];
  }).sort((a, b) => a.time.localeCompare(b.time));
}

export const dayId = (date: string, slot = 1) => `CD-${date}${slot > 1 ? `-${slot}` : ""}`;
/** The brief for one post of a day. Optional overrides let the owner pick the line or angle. The second post of a day is about something else than the first. */
export function makeBrief(s: Store, date: string, nowIso: string, o: { line?: LineId; angle?: AngleId; test?: boolean; slot?: number; extra?: string /* the time now, for a post on top of the plan */ } = {}): ContentDay {
  const cfg = contentSettings(s), slot = o.slot ?? 1, ranked = analyseTopics(s, date, cfg, slot), twin = (s.contentDays ?? []).filter((d) => d.date === date && (d.slot ?? 1) !== slot);
  const asked = ranked.filter((c) => (!o.line || c.line === o.line) && (!o.angle || c.angle === o.angle)), fresh = asked.filter((c) => !twin.some((d) => d.line === c.line && d.angle === c.angle)), able = fresh.filter((c) => c.needs.every((n) => n.have >= n.min));
  // nobody is there to send footage when the second post is due or the autopilot runs: take the best idea that can be made from what is in the library
  const pick = ((slot > 1 || cfg.autopilot) && !o.angle ? able[0] : undefined) ?? fresh[0] ?? asked[0] ?? ranked[0], times = slot > 1 ? cfg.secondTimes : cfg.postTimes;
  const line = lineById(pick.line)!, angle = angleById(pick.angle)!;
  const platforms = o.extra ? extraTimes(s, date, o.extra, slot) : cfg.platforms.filter((p) => PLATFORMS.some((x) => x.id === p)).map((p) => ({ platform: p, time: times[p] ?? (slot > 1 ? "20:00" : "16:00") })).sort((a, b) => a.time.localeCompare(b.time));
  return {
    id: dayId(date, slot), date, ...(slot > 1 ? { slot } : {}), ...(o.extra ? { extra: true } : {}), line: line.id, angle: angle.id, title: `${angle.name}: ${line.name}`, why: [...pick.why, angle.what], platforms,
    post: cfg.postLangs?.length ? cfg.postLangs : POSTED, langs: [...new Set([...(cfg.postLangs?.length ? cfg.postLangs : POSTED), ...(cfg.lineLangs[line.id] ?? [])])], screenLang: cfg.screenLang, seconds: cfg.seconds, needs: pick.needs, status: "brief", createdAt: nowIso,
    log: [{ t: nowIso, who: "Marketing", text: `Brief: ${angle.name} for ${line.name} (score ${pick.score.toFixed(2)})` }], versions: [], feedback: [], params: { ...DEFAULT_PARAMS, ...(cfg.style?.params ?? {}), ...(slot > 1 ? { hookSkip: slot - 1 } : {}), ...((w) => (w ? { words: w } : {}))(freshWords(s, date, line.id, angle.id, slot, cfg.platforms)) }, packaged: {}, test: o.test,
  };
}
