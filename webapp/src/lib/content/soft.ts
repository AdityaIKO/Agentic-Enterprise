/** The "soft" look, pure: the photo or clip fills the frame, and where the words stand it melts into a dark ground instead of ending at a box.
 *  photo: a full picture, words at the foot. panel: words on top, the picture melts out of the ground below them (for wide or smaller photos).
 *  paper: the page of a spec sheet, for LinkedIn. Video: one picture melts into the next while the words come in piece by piece at one fixed place.
 *  How dark the shade gets is set by the renderer per photo: as much as the words need, and no more. */
import { platformById, LANGS } from "../agents/content";
import { FLAME, INK, INK_SOFT, NIGHT, PAPER, brandmark, column, face, svg, type Area, type Item, type Layer, type Look, type Pen } from "./letters";
import type { EditPlan, EditSlot } from "./types";

const DUSK = "#1a2029", GLOW = "#8f1238", GREY = "#c9ced6";
const ease = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
/** 0 before a, 1 after b, softly in between (a may lie behind b). */
const rise = (a: number, b: number) => (v: number) => ease((v - a) / (b - a));
type Curve = (v: number) => number;
const most = (...f: Curve[]): Curve => (v) => Math.max(...f.map((g) => g(v)));

export function soft(plan: EditPlan, slot: EditSlot, look: Look = {}): Layer {
  const p = platformById(plan.platform), W = plan.w, H = plan.h, rtl = !!LANGS.find((l) => l.id === plan.lang)?.rtl, wide = W > H, tall = H > W * 1.5, k = plan.params.textScale || 1, scrim = look.scrim ?? 1;
  const u = Math.min(W, H) / 1080, S = (n: number) => Math.round(n * u), T = (n: number) => Math.round(n * u * k), two = (n: number) => 2 * Math.round(n / 2), deep = Math.min(0.97, 0.7 + 0.2 * scrim), full: Area = { x: 0, y: 0, w: W, h: H };
  const side = wide ? Math.round(W * 0.045) : Math.max(Math.round(W * 0.068), p.safeRight ?? 0);
  const pen = (o: Partial<Pen> = {}): Pen => ({ parts: [], boxes: [], lang: plan.lang, rtl, left: side, right: W - side, onPhoto: true, mid: !wide, steps: [], ...o });
  // the ground: night blue, a little lighter towards the foot, with a low red glow in one corner
  const sky = `<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${NIGHT}"/><stop offset="1" stop-color="${DUSK}"/></linearGradient><radialGradient id="low" gradientUnits="userSpaceOnUse" cx="${rtl && wide ? W : wide ? 0 : W}" cy="${H}" r="${Math.round(Math.min(W, H) * 0.62)}"><stop offset="0" stop-color="${GLOW}" stop-opacity="0.5"/><stop offset="0.5" stop-color="${GLOW}" stop-opacity="0.16"/><stop offset="1" stop-color="${GLOW}" stop-opacity="0"/></radialGradient>`;
  /** The ground laid over the picture, as strong at each height (or, across, at each width) as the curve says. */
  const veil = (f: Curve, across = false, fill = "") => {
    const n = 40, len = across ? W : H, stops = Array.from({ length: n + 1 }, (_, i) => `<stop offset="${(i / n).toFixed(3)}" stop-color="#fff" stop-opacity="${Math.min(1, Math.max(0, f((len * i) / n))).toFixed(3)}"/>`).join(""), all = `width="${W}" height="${H}"`;
    return { defs: `${fill ? "" : sky}<linearGradient id="v" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${across ? W : 0}" y2="${across ? 0 : H}">${stops}</linearGradient><mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" ${all}><rect ${all} fill="url(#v)"/></mask>`,
      body: `<g mask="url(#m)">${fill ? `<rect ${all} fill="${fill}"/>` : `<rect ${all} fill="url(#sky)"/><rect ${all} fill="url(#low)"/>`}</g>` };
  };
  const done = (q: Pen, v: { defs: string; body: string }, mark: { svg: string; area: Area }, photo: Area = full, ground = NIGHT): Layer => {
    const cut = [...new Set([...(q.steps ?? []), q.parts.length])].sort((a, b) => a - b), steps = cut.slice(0, -1).map((a, i) => q.parts.slice(a, cut[i + 1]).join("")).filter(Boolean).map((x) => svg(W, H, x));
    return { back: svg(W, H, v.body + mark.svg, v.defs), shade: svg(W, H, v.body, v.defs), front: svg(W, H, q.parts.join("")), steps, boxes: q.boxes, photo, ground, logo: mark.area };
  };
  const top = (y: number): Curve => (v) => 0.8 * (1 - ease((v - y * 0.6) / (y * 0.9 + S(60))));         // a light shade behind the brand at the top edge
  const site: Item = { t: "line", text: "krakacoal.com", size: T(28), fill: GREY, bold: true, spaced: true };

  if (plan.kind === "image") {
    const facts = slot.facts ?? [], want = slot.layout ?? "panel", kick = (size: number, lines = 2, fill = FLAME): Item => ({ t: "line", text: slot.kicker ?? "", size: T(size), fill, bold: true, spaced: true, lines });
    if (wide) {                                                                       // X post, YouTube thumbnail: words on the left, the picture melts out from behind them
      const thumb = plan.platform === "yt-thumb", colW = Math.round(W * (thumb ? 0.5 : 0.45)), q = pen(rtl ? { left: W - colW, right: W - side } : { right: colW }), b = brandmark(look, { x: rtl ? q.right : q.left, y: Math.max(p.safeTop, S(64)), h: S(70), rtl, ink: "#ffffff", name: true });
      const items: Item[] = [kick(thumb ? 38 : 30), { t: "gap", h: S(14) }, { t: "head", text: slot.text[0] ?? "", size: T(thumb ? 178 : 132), lines: 3, fill: "#ffffff", min: T(84), accent: FLAME }];
      if (!thumb) items.push({ t: "gap", h: S(20) }, { t: "rule", w: S(84), h: S(7), fill: FLAME }, { t: "gap", h: S(32) }, { t: "pills", facts, size: T(32), stack: true }, { t: "gap", h: S(28) }, { ...site, size: T(27) });
      const end = H - Math.max(p.safeBottom, S(66)); column(q, items, { yEnd: end, max: end - b.area.y - b.area.h - S(30) });
      const part = want !== "photo", from = two(W * 0.3), photo: Area = part ? { x: rtl ? 0 : from, y: 0, w: W - from, h: H } : full, away = part ? rise(W * 0.8, from) : rise(W * 0.86, W * 0.4), curve: Curve = (x) => (part ? 1 : deep) * away(x);
      return done(q, veil(rtl ? (x) => curve(W - x) : curve, true), b, photo);
    }
    const q = pen(), brandH = S(tall ? 72 : 64), b = brandmark(look, { x: W / 2, y: Math.max(p.safeTop, S(54)), h: brandH, rtl, ink: want === "paper" ? INK : "#ffffff", name: true, mid: true }), low = b.area.y + brandH, foot = H - Math.max(p.safeBottom, S(54));
    if (want === "paper") {                                                           // the page of a spec sheet: words and numbers above, the photo comes out of the paper below
      const s = pen({ mid: false, onPhoto: false, steps: undefined }), m = brandmark(look, { x: rtl ? s.right : s.left, y: Math.max(p.safeTop, S(58)), h: S(54), rtl, ink: INK, name: true });
      const at = column(s, [{ t: "gap", h: S(98) }, { t: "line", text: slot.kicker ?? "", size: T(36), fill: "#b83200", bold: true }, { t: "gap", h: S(10) }, { t: "head", text: slot.text[0] ?? "", size: T(126), lines: 2, fill: INK, min: T(76), accent: "#c23a00" }, { t: "gap", h: S(24) }, { t: "facts", facts, size: T(plan.platform === "linkedin" ? 42 : 50), fill: INK, soft: INK_SOFT, rule: "#cbc6bd", rows: true }], { y: m.area.y, max: H * 0.62 });
      const f = face("en", "bold"), y0 = m.area.y, size = T(34); s.parts.push(`<text x="${rtl ? s.left : s.right}" y="${y0 + S(40)}" font-size="${size}" font-weight="${f.weight}" font-family="${f.family}" fill="${INK}" text-anchor="${rtl ? "start" : "end"}">krakacoal.com</text>`);
      const y = Math.round(at.end + S(6)); return done(s, veil(rise(y + S(120), y), false, PAPER), m, { x: 0, y, w: W, h: H - y }, PAPER);
    }
    if (want === "photo") {
      const at = column(q, [kick(tall ? 32 : 30), { t: "gap", h: S(14) }, { t: "head", text: slot.text[0] ?? "", size: T(tall ? 152 : 140), lines: tall ? 3 : 2, fill: "#ffffff", min: T(80), accent: FLAME }, { t: "gap", h: S(28) }, { t: "pills", facts, size: T(tall ? 34 : 32) }, { t: "gap", h: S(28) }, slot.cta ? { t: "line", text: slot.cta, size: T(38), fill: "#ffffff", bold: true, lines: 2 } : site], { yEnd: foot, max: H * 0.5 });
      return done(q, veil(most(top(low), (y) => deep * rise(at.y - S(260), at.y + S(40))(y))), b);
    }
    const head = column(q, [kick(tall ? 32 : 30), { t: "gap", h: S(14) }, { t: "head", text: slot.text[0] ?? "", size: T(tall ? 156 : 138), lines: tall ? 3 : 2, fill: "#ffffff", min: T(80), accent: FLAME }], { y: low + S(tall ? 40 : 30), max: H * 0.32 });
    const tags = column(q, [{ t: "pills", facts, size: T(tall ? 34 : 32) }, { t: "gap", h: S(26) }, slot.cta ? { t: "line", text: slot.cta, size: T(38), fill: "#ffffff", bold: true, lines: 2 } : site], { yEnd: foot, max: H * 0.2 }), y = Math.round(head.end - S(30));
    return done(q, veil(most(rise(head.end + S(tall ? 260 : 190), head.end - S(10)), (v) => deep * rise(tags.y - S(tall ? 160 : 210), tags.y + S(10))(v))), b, { x: 0, y, w: W, h: H - y });
  }

  // ---- video: the brand and the words keep their place from the first to the last shot, only the picture changes
  const [big, small] = slot.text, hook = slot.role === "hook", textEnd = H - p.safeBottom - S(10);
  if (slot.role === "end") {                                                          // the brand in the middle, the last picture dimmed behind it
    const q = pen({ mid: true }), h = S(wide ? 120 : 128), items: Item[] = [{ t: "gap", h: h + S(44) }, { t: "line", text: small ?? "krakacoal.com", size: T(wide ? 46 : 50), fill: "#ffffff", bold: true, spaced: true }, { t: "gap", h: S(46) }, { t: "pills", facts: big ? [[big, ""]] : [], size: T(40) }], dry = column(pen({ mid: true }), items, { y: 0 });
    const y = Math.round(p.safeTop + (H - p.safeBottom - p.safeTop - dry.end) / 2); column(q, items, { y }); const b = brandmark(look, { x: W / 2, y, h, rtl, ink: "#ffffff", name: true, mid: true });
    const warm = `<radialGradient id="warm" gradientUnits="userSpaceOnUse" cx="${W / 2}" cy="${y + h / 2}" r="${S(560)}"><stop offset="0" stop-color="${FLAME}" stop-opacity="0.2"/><stop offset="0.5" stop-color="${FLAME}" stop-opacity="0.06"/><stop offset="1" stop-color="${FLAME}" stop-opacity="0"/></radialGradient>`, v = veil(() => Math.min(0.95, deep - 0.04));
    return done(q, { defs: v.defs + warm, body: `${v.body}<rect width="${W}" height="${H}" fill="url(#warm)"/>` }, b);
  }
  if (wide) {
    const q = pen(rtl ? { left: Math.round(W * 0.54), right: W - side } : { right: Math.round(W * 0.46) }), b = brandmark(look, { x: rtl ? q.right : q.left, y: p.safeTop + S(8), h: S(74), rtl, ink: "#ffffff", name: true }), from = two(W * 0.3), photo: Area = slot.melt ? { x: rtl ? 0 : from, y: 0, w: W - from, h: H } : full;
    if (slot.text.length) column(q, hook ? [{ t: "line", text: small ?? "", size: T(32), fill: FLAME, bold: true, spaced: true, lines: 2 }, { t: "gap", h: S(14) }, { t: "head", text: big, size: T(138), lines: 3, fill: "#ffffff", min: T(80), accent: FLAME }] : [{ t: "head", text: big, size: T(180), lines: 2, fill: "#ffffff", min: T(84) }, { t: "head", text: small ?? "", size: T(72), lines: 2, fill: FLAME, min: T(44) }], { yEnd: H - p.safeBottom - S(30), max: H - p.safeBottom - S(70) - b.area.y - b.area.h });
    const curve: Curve = slot.melt ? rise(W * 0.78, from) : (x) => (slot.text.length ? deep : 0.55) * rise(W * (slot.text.length ? 0.74 : 0.4), W * (slot.text.length ? 0.26 : 0))(x);
    return done(q, veil(rtl ? (x) => curve(W - x) : curve, true), b, photo);
  }
  const q = pen(), b = brandmark(look, { x: W / 2, y: p.safeTop + S(8), h: S(74), rtl, ink: "#ffffff", name: true, mid: true }), low = b.area.y + b.area.h, part = two(H - p.safeBottom - S(p.safeBottom > 400 ? 250 : 330)), photo: Area = slot.melt ? { x: 0, y: 0, w: W, h: part } : full;
  let y = textEnd - S(120);
  if (slot.text.length) y = column(q, hook ? [{ t: "line", text: small ?? "", size: T(32), fill: FLAME, bold: true, spaced: true, lines: 2 }, { t: "gap", h: S(16) }, { t: "head", text: big, size: T(150), lines: 3, fill: "#ffffff", min: T(84), accent: FLAME }] : [{ t: "head", text: big, size: T(196), lines: 1, fill: "#ffffff", min: T(88) }, { t: "head", text: small ?? "", size: T(78), lines: 2, fill: FLAME, min: T(46) }], { yEnd: textEnd, max: textEnd - low - S(120) }).y;
  // a picture that covers only the upper part ends in the ground before its own edge; a full one keeps shining through
  const foot: Curve = slot.melt ? most(rise(part - S(430), part - S(6)), (v) => deep * rise(y - S(340), y + S(30))(v)) : slot.text.length ? (v) => deep * rise(y - S(360), y + S(40))(v) : () => 0;
  return done(q, veil(most(top(low), foot)), b, photo);
}
