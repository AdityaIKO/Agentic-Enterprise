/** Daily topic analysis and the content brief, pure. Picks one product line and one angle for the day and says why.
 *  Inputs are only what the app records: earlier content days and how the owner decided on them, post numbers read back from Meta,
 *  recent inquiries, the asset library and the owner's settings (seasons are the owner's own dates, editable). Nothing is fetched from the internet and there are no trend guesses. */
import type { Store, Product } from "../types";
import { PLATFORMS, pack, headline, specLine, SITE, type LangId, type PlatformId } from "../agents/content";
import { LINES, lineById, lineProduct, type LineId } from "./lines";
import { usable } from "./assets";
import { performance } from "./learn";
import type { AngleId, ContentDay, ContentSettings, EditParams, ShotType } from "./types";

export interface Angle { id: AngleId; name: string; needs: { shots: ShotType[]; min: number }[]; hook: ShotType[]; body: ShotType[]; proof: ShotType[]; trust: boolean; what: string }
export const ANGLES: Angle[] = [
  { id: "close-up", name: "Product close-up", needs: [{ shots: ["product"], min: 2 }], hook: ["product", "ember"], body: ["product"], proof: ["packing", "lab", "product"], trust: false, what: "The charcoal up close: shape, size and finish." },
  { id: "burn", name: "Burn test", needs: [{ shots: ["ember", "burn-test"], min: 2 }, { shots: ["product"], min: 1 }], hook: ["ember", "burn-test"], body: ["burn-test", "ember", "product"], proof: ["burn-test", "lab"], trust: false, what: "Lighting and burning: glow, ash, how long it lasts." },
  { id: "process", name: "How it is made", needs: [{ shots: ["process"], min: 2 }, { shots: ["product"], min: 1 }], hook: ["process", "product"], body: ["process", "team"], proof: ["product", "lab"], trust: true, what: "Production steps from raw material to finished charcoal." },
  { id: "packing", name: "Packing and loading", needs: [{ shots: ["packing", "loading"], min: 2 }], hook: ["loading", "packing"], body: ["packing", "loading"], proof: ["loading", "packing"], trust: true, what: "Boxes, bags and container loading: proof you ship full containers." },
  { id: "quality", name: "Quality check", needs: [{ shots: ["lab"], min: 1 }, { shots: ["product"], min: 1 }], hook: ["lab", "product"], body: ["lab", "product"], proof: ["lab"], trust: true, what: "How each batch is checked before it ships." },
  { id: "question", name: "Buyer question", needs: [{ shots: ["product", "packing", "ember", "loading"], min: 1 }], hook: ["product", "ember", "packing"], body: ["product", "packing", "loading"], proof: ["packing", "loading", "product"], trust: false, what: "Answers the first questions a buyer asks: origin, terms, minimum order." },
];
export const angleById = (id: string) => ANGLES.find((a) => a.id === id);

/** On-screen text for each part of a video, in one language. Every string comes from the verified-claim language packs (no new claims). */
export function angleTexts(angle: AngleId, p: Product, lang: LangId): { hook: string[]; body: string[][]; proof: string[]; end: string[] } {
  const k = pack(lang), v = k.verified.split(" · "), end = [k.cta, `KrakaCoal · ${SITE}`];
  switch (angle) {
    case "close-up": return { hook: [headline(p, lang)], body: [[specLine(p, lang)], [k.chips[p.category]]], proof: [v[0]], end };
    case "burn": return { hook: [k.chips[p.category]], body: [[specLine(p, lang)]], proof: [v[0]], end };
    case "process": return { hook: [k.hook], body: [[headline(p, lang)]], proof: [v[0]], end };
    case "packing": return { hook: [k.hook], body: [[k.shipping]], proof: [v[2] ?? v[0]], end };
    case "quality": return { hook: [k.why], body: [[v[0]]], proof: [specLine(p, lang)], end };
    case "question": return { hook: [k.hook], body: [[headline(p, lang)], [k.shipping]], proof: [v[2] ?? v[0]], end };
  }
}

// ---------------------------------------------------------------- settings
export const DEFAULT_PLATFORMS: PlatformId[] = ["ig-reel", "ig-story-video", "ig-feed", "tiktok", "yt-short", "fb-feed", "linkedin", "wa-status"];
export function defaultContentSettings(): ContentSettings {
  return {
    on: true, briefTime: "06:30", editTime: "07:00", seconds: 15, screenLang: "en", platforms: DEFAULT_PLATFORMS,
    // starting points in Jakarta time: midday in the Gulf and morning in Europe, while you are awake to post. Adjust them from your own results.
    postTimes: { "wa-status": "12:00", linkedin: "14:00", "ig-feed": "16:00", "ig-reel": "16:00", "fb-feed": "16:30", "yt-short": "17:00", tiktok: "19:00", "yt-thumb": "17:00", "yt-video": "17:00", "ig-story": "16:00", "fb-story": "16:30", "x-post": "15:00", "ig-story-video": "11:00", "fb-story-video": "11:30" },
    lineLangs: { coconut: ["en", "ar", "tr"], "coconut-bbq": ["en", "tr", "ar"], sawdust: ["en", "ko"], halaban: ["en", "de"], tamarind: ["en", "de", "nl"], mixed: ["en", "nl"] },
    // the owner's own buying windows (approximate; edit them): importers order ahead of these periods
    seasons: [
      { name: "Shisha stock-up before Ramadan 2027", lines: ["coconut"], from: "2026-12-07", to: "2027-03-07" },
      { name: "European BBQ season orders 2027", lines: ["halaban", "tamarind", "mixed", "sawdust"], from: "2027-02-01", to: "2027-06-30" },
    ],
  };
}
export function contentSettings(s: Pick<Store, "settings">): ContentSettings {
  const d = defaultContentSettings(), c = s.settings.content;
  return c ? { ...d, ...c, postTimes: { ...d.postTimes, ...c.postTimes }, lineLangs: { ...d.lineLangs, ...c.lineLangs } } : d;
}
export const DEFAULT_PARAMS: EditParams = { pace: 1, brightness: 0, textScale: 1, music: true, frame: "auto", cards: true, cardSec: 1.9 };

// ---------------------------------------------------------------- topic analysis
const DAY = 86400000;
const days = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / DAY);
const h32 = (t: string) => { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };

export interface Candidate { line: LineId; angle: AngleId; score: number; why: string[]; needs: { shot: ShotType; min: number; have: number }[] }
/** Every line and angle, scored, best first. Each score is a sum of plain reasons, so the brief can say why. */
export function analyseTopics(s: Store, date: string, cfg = contentSettings(s)): Candidate[] {
  const hist = (s.contentDays ?? []).filter((d) => d.date < date && d.status !== "skipped" && d.status !== "failed");
  const lib = s.contentAssets ?? [];
  const recentInq = s.inquiries.filter((i) => Date.parse(i.createdAt) >= Date.parse(date) - 14 * DAY && Date.parse(i.createdAt) < Date.parse(date) + DAY);
  const inqBy = (cat: string) => recentInq.filter((i) => i.parsed?.category === cat).length, maxInq = Math.max(1, ...["coconut", "sawdust", "hardwood"].map(inqBy));
  const trustRecent = hist.some((d) => days(date, d.date) <= 6 && angleById(d.angle)?.trust);
  const out: Candidate[] = [];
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
      out.push({ line: line.id, angle: angle.id, score: +(score + h32(`${date}|${line.id}|${angle.id}`) * 0.05).toFixed(3), why, needs });
    }
  }
  return out.sort((a, b) => b.score - a.score);
}

/** Footage the brief needs, counted against the library as it is now. */
export function needsNow(s: Store, d: Pick<ContentDay, "line" | "angle">): ContentDay["needs"] {
  const mine = usable(s.contentAssets ?? [], { line: d.line }).filter((a) => a.kind !== "music"), a = angleById(d.angle)!;
  return a.needs.map((nd) => ({ shot: nd.shots[0], min: nd.min, have: mine.filter((x) => nd.shots.includes(x.shot)).length }));
}

/** The brief for a day. Optional overrides let the owner pick the line or angle. LinkedIn is left out at weekends. */
export function makeBrief(s: Store, date: string, nowIso: string, o: { line?: LineId; angle?: AngleId; test?: boolean } = {}): ContentDay {
  const cfg = contentSettings(s), ranked = analyseTopics(s, date, cfg);
  const pick = ranked.find((c) => (!o.line || c.line === o.line) && (!o.angle || c.angle === o.angle)) ?? ranked[0];
  const line = lineById(pick.line)!, angle = angleById(pick.angle)!, dow = new Date(`${date}T12:00:00Z`).getUTCDay(), weekend = dow === 0 || dow === 6;
  const platforms = cfg.platforms.filter((p) => !(weekend && p === "linkedin") && PLATFORMS.some((x) => x.id === p)).map((p) => ({ platform: p, time: cfg.postTimes[p] ?? "16:00" })).sort((a, b) => a.time.localeCompare(b.time));
  void lineProduct;
  return {
    id: `CD-${date}`, date, line: line.id, angle: angle.id, title: `${angle.name}: ${line.name}`, why: [...pick.why, angle.what], platforms,
    langs: cfg.lineLangs[line.id] ?? ["en"], screenLang: cfg.screenLang, seconds: cfg.seconds, needs: pick.needs, status: "brief", createdAt: nowIso,
    log: [{ t: nowIso, who: "Marketing", text: `Brief: ${angle.name} for ${line.name} (score ${pick.score.toFixed(2)})` }], versions: [], feedback: [], params: { ...DEFAULT_PARAMS, ...(cfg.style?.params ?? {}) }, packaged: {}, test: o.test,
  };
}
