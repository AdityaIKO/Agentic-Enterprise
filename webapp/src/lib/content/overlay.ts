/** Layouts of every picture and video shot as SVG, pure: shared by the renderer and the reviews (text inside the safe zone, size, lines, words).
 *  Two looks. "soft" (the standard, soft.ts): the picture fills the frame and the words stand on it, on a shade that melts into the picture. "box" (this
 *  file): the picture stays clean and the words sit beside it on a plain panel. Two typefaces, no stickers, fake buttons, emoji or black text slides.
 *  "back" holds what stands still (panel, shade, brand), "front" the words, so a video can bring the words in without moving anything else. */
import { platformById, LANGS } from "../agents/content";
import { COAL, PAPER, INK, FIRE, EMBER, MUTED, INK_SOFT, brandmark, column, face, measure, svg, type Area, type Item, type Layer, type Look, type Pen } from "./letters";
import { soft } from "./soft";
import type { EditPlan, EditSlot } from "./types";
export { COAL, PAPER, INK, FIRE, EMBER, MUTED, INK_SOFT, measure, breakLines, type Area, type TextBox, type Brandmark, type Look, type Layer } from "./letters";

// ---------------------------------------------------------------- the layouts
export type ImageLayout = "panel" | "paper" | "photo";
const shade = (id: string, down: boolean, k: number) => `<linearGradient id="${id}" x1="0" y1="${down ? 0 : 1}" x2="0" y2="${down ? 1 : 0}"><stop offset="0" stop-color="${COAL}" stop-opacity="${Math.min(1, 0.9 * k).toFixed(2)}"/><stop offset="0.55" stop-color="${COAL}" stop-opacity="${Math.min(1, 0.7 * k).toFixed(2)}"/><stop offset="1" stop-color="${COAL}" stop-opacity="0"/></linearGradient>`;

/** Where the footage of a shot goes, and everything around and on it. */
export function layout(plan: EditPlan, slot: EditSlot, look: Look = {}): Layer {
  if (plan.look === "soft") return soft(plan, slot, look);
  const p = platformById(plan.platform), W = plan.w, H = plan.h, rtl = !!LANGS.find((l) => l.id === plan.lang)?.rtl, wide = W > H, tall = H > W * 1.5, k = (plan.params.textScale || 1), scrim = look.scrim ?? 1;
  const pad = Math.round(wide ? W * 0.045 : W * 0.068), pen = (onPhoto = false, left = pad, right = W - Math.max(pad, p.safeRight ?? 0)): Pen => ({ parts: [], boxes: [], lang: plan.lang, rtl, left, right, onPhoto });
  const edge = (q: Pen) => (rtl ? q.right : q.left), u = Math.min(W, H) / 1080;                                       // u: one design pixel of a 1080 px wide post
  const done = (q: Pen, back: string, photo: Area, ground: string, logo?: Area, defs = ""): Layer => ({ back: svg(W, H, back, defs), front: svg(W, H, q.parts.join("")), boxes: q.boxes, photo, ground, logo });
  const two = (n: number) => 2 * Math.round(n / 2);                                      // video needs even numbers for the footage area
  const S = (n: number) => Math.round(n * u), T = (n: number) => Math.round(n * u * k), box = (a: Area, fill: string) => `<rect x="${a.x}" y="${a.y}" width="${a.w}" height="${a.h}" fill="${fill}"/>`, full: Area = { x: 0, y: 0, w: W, h: H };

  if (plan.kind === "image") {
    const head = slot.text[0] ?? "", facts = slot.facts ?? [], kick = slot.kicker ?? "", want = slot.layout ?? "panel";
    if (wide) {                                                                       // X post, YouTube thumbnail
      const thumb = plan.platform === "yt-thumb", colW = Math.round(W * (thumb ? 0.48 : 0.45)), light = want === "paper", ground = light ? PAPER : COAL, ink = light ? INK : "#ffffff", soft = light ? INK_SOFT : MUTED;
      const q = pen(want === "photo", rtl ? W - colW + S(20) : pad, rtl ? W - pad : colW - S(30)), photo: Area = want === "photo" ? full : { x: rtl ? 0 : colW, y: 0, w: W - colW, h: H };
      const b = brandmark(look, { x: edge(q), y: Math.max(p.safeTop, S(64)), h: S(66), rtl, ink, name: true });
      const items: Item[] = [{ t: "line", text: kick, size: T(thumb ? 44 : 38), fill: light ? INK_SOFT : EMBER, bold: true, lines: 2 }, { t: "gap", h: S(18) }, { t: "head", text: head, size: T(thumb ? 178 : 136), lines: thumb ? 3 : 3, fill: ink, min: T(84) }];
      if (!thumb) items.push({ t: "gap", h: S(34) }, { t: "facts", facts, size: T(54), fill: ink, soft, rule: light ? "#c9c4bb" : "#3a3a40" });
      column(q, items, { yEnd: H - Math.max(p.safeBottom, S(76)), max: H - Math.max(p.safeBottom, S(76)) - b.area.y - b.area.h - S(30) });
      const g = `<linearGradient id="g" x1="${rtl ? 1 : 0}" y1="0" x2="${rtl ? 0 : 1}" y2="0"><stop offset="0" stop-color="${COAL}" stop-opacity="${Math.min(1, 0.94 * scrim).toFixed(2)}"/><stop offset="0.45" stop-color="${COAL}" stop-opacity="${Math.min(1, 0.78 * scrim).toFixed(2)}"/><stop offset="0.78" stop-color="${COAL}" stop-opacity="0"/></linearGradient>`;
      return done(q, (want === "photo" ? `<rect width="${W}" height="${H}" fill="url(#g)"/>` : box({ x: rtl ? W - colW : 0, y: 0, w: colW, h: H }, ground)) + b.svg, photo, ground, b.area, want === "photo" ? g : "");
    }
    if (tall) {                                                                       // stories and WhatsApp status: the call to action is a reply
      const end = H - p.safeBottom, q = pen(want === "photo"), light = want === "paper", ink = light ? INK : "#ffffff", ground = light ? PAPER : COAL, brandH = S(62);
      const items: Item[] = [{ t: "gap", h: brandH + S(34) }, { t: "head", text: head, size: T(148), lines: 3, fill: ink, min: T(88) }, { t: "gap", h: S(26) }, { t: "facts", facts, size: T(64), fill: ink, soft: light ? INK_SOFT : MUTED, rule: light ? "#c9c4bb" : "#3a3a40" }, { t: "gap", h: S(34) }, { t: "line", text: slot.cta ?? "", size: T(42), fill: light ? "#b83200" : EMBER, bold: true, lines: 2 }];
      const at = column(q, items, { yEnd: end, max: H * 0.42 }), top = Math.round(at.y - S(want === "photo" ? 0 : 54)), b = brandmark(look, { x: edge(q), y: Math.round(at.y), h: brandH, rtl, ink, name: true });
      if (want === "photo") { const y = Math.round(at.y - S(330)); return done(q, `<rect x="0" y="${y}" width="${W}" height="${H - y}" fill="url(#g)"/>${b.svg}`, full, COAL, b.area, shade("g", false, scrim)); }
      return done(q, box({ x: 0, y: top, w: W, h: H - top }, ground) + b.svg, { x: 0, y: 0, w: W, h: top }, ground, b.area);
    }
    // 4:5 posts
    const q = pen(want === "photo"), rows = plan.platform === "linkedin", brandH = S(54);
    const site = (y: number, fill: string) => { const t = "krakacoal.com", f = face("en", "bold"), size = T(34); q.parts.push(`<text x="${rtl ? q.left : q.right}" y="${y + brandH * 0.74}" font-size="${size}" font-weight="${f.weight}" font-family="${f.family}" fill="${fill}" text-anchor="${rtl ? "start" : "end"}">${t}</text>`); q.boxes.push({ x: rtl ? q.left : q.right - measure(t, size, f), y, w: measure(t, size, f), h: brandH, lines: 1, words: 1, size, maxLines: 1 }); };
    if (want === "paper") {                                                           // the page of a spec sheet: words and numbers above, the photo below
      const y0 = Math.max(p.safeTop, S(58)), b = brandmark(look, { x: edge(q), y: y0, h: brandH, rtl, ink: INK, name: true }); site(y0, INK);
      const at = column(q, [{ t: "gap", h: brandH + S(44) }, { t: "line", text: kick, size: T(36), fill: "#b83200", bold: true }, { t: "gap", h: S(10) }, { t: "head", text: head, size: T(126), lines: 2, fill: INK, min: T(76) }, { t: "gap", h: S(24) }, { t: "facts", facts, size: T(rows ? 42 : 52), fill: INK, soft: INK_SOFT, rule: "#cbc6bd", rows }], { y: y0, max: H * 0.6 });
      const top = Math.round(at.end + S(34)); return done(q, box({ x: 0, y: 0, w: W, h: top }, PAPER) + b.svg, { x: 0, y: top, w: W, h: H - top }, PAPER, b.area);
    }
    const foot = H - Math.max(p.safeBottom, S(52)) - brandH, b = brandmark(look, { x: edge(q), y: foot, h: brandH, rtl, ink: "#ffffff", name: true }); site(foot, "#ffffff");
    const at = column(q, [{ t: "line", text: kick, size: T(36), fill: EMBER, bold: true }, { t: "gap", h: S(10) }, { t: "head", text: head, size: T(want === "photo" ? 138 : 126), lines: 2, fill: "#ffffff", min: T(76) }, { t: "gap", h: S(24) }, { t: "facts", facts, size: T(52), fill: "#ffffff", soft: MUTED, rule: want === "photo" ? "rgba(255,255,255,.3)" : "#3a3a40" }], { yEnd: foot - S(38), max: H * 0.5 });
    if (want === "photo") { const y = Math.round(at.y - S(300)); return done(q, `<rect x="0" y="${y}" width="${W}" height="${H - y}" fill="url(#g)"/>${b.svg}`, full, COAL, b.area, shade("g", false, scrim)); }
    const top = Math.round(at.y - S(44)); return done(q, box({ x: 0, y: top, w: W, h: H - top }, COAL) + b.svg, { x: 0, y: 0, w: W, h: top }, COAL, b.area);
  }

  // ---- video. The mark stays in the same corner in every shot; the panel starts where the app's caption and buttons begin, so they never cover the product.
  const mark = (q: Pen) => brandmark(look, { x: edge(q), y: p.safeTop + S(8), h: S(74), rtl, ink: "#ffffff", name: false });
  const [big, small] = slot.text;
  if (wide) {
    const colW = two(W * 0.34), q = pen(!slot.panel && slot.role !== "end", rtl ? W - colW + S(10) : pad, rtl ? W - pad : colW - S(20)), hook = pen(true, rtl ? Math.round(W * 0.42) : pad, rtl ? W - pad : Math.round(W * 0.58));
    if (slot.panel || slot.role === "end") {
      const m = mark(q), end = slot.role === "end";
      column(q, end ? [{ t: "line", text: small ?? "krakacoal.com", size: T(66), fill: "#ffffff", bold: true }, { t: "gap", h: S(14) }, { t: "line", text: big ?? "", size: T(42), fill: EMBER, bold: true, lines: 2 }] : [{ t: "head", text: big ?? "", size: T(slot.role === "hook" ? 128 : 150), lines: slot.role === "hook" ? 4 : 2, fill: "#ffffff", min: T(70) }, { t: "gap", h: S(14) }, { t: "line", text: small ?? "", size: T(44), fill: slot.role === "hook" ? EMBER : MUTED, lines: 2 }], { yEnd: H - p.safeBottom - S(40), max: H - p.safeBottom - S(40) - m.area.y - m.area.h - S(30) });
      return done(q, box({ x: rtl ? W - colW : 0, y: 0, w: colW, h: H }, COAL) + m.svg, { x: rtl ? 0 : colW, y: 0, w: W - colW, h: H }, COAL, m.area);
    }
    const m = mark(hook); if (!slot.text.length) return done(hook, m.svg, full, COAL, m.area);
    const at = column(hook, [{ t: "head", text: big, size: T(slot.role === "hook" ? 156 : 110), lines: 2, fill: "#ffffff", min: T(70) }, { t: "gap", h: S(10) }, { t: "line", text: small ?? "", size: T(44), fill: EMBER, bold: true }], { yEnd: H - p.safeBottom - S(20) }), y = Math.round(at.y - S(260));
    return done(hook, `<rect x="0" y="${y}" width="${W}" height="${H - y}" fill="url(#g)"/>${m.svg}`, full, COAL, m.area, shade("g", false, scrim));
  }
  const q = pen(!slot.panel && slot.role !== "end"), m = mark(q), textEnd = H - p.safeBottom - S(10);
  if (slot.panel || slot.role === "end") {
    const top = two(H - p.safeBottom - S(p.safeBottom > 400 ? 356 : 400)), end = slot.role === "end", hook = slot.role === "hook", y = top + S(54);
    const items: Item[] = end ? [{ t: "line", text: small ?? "krakacoal.com", size: T(104), fill: "#ffffff", bold: true }, { t: "gap", h: S(16) }, { t: "line", text: big ?? "", size: T(52), fill: EMBER, bold: true, lines: 2 }]
      : [{ t: "head", text: big ?? "", size: T(hook ? 128 : 172), lines: hook ? 2 : 1, fill: "#ffffff", min: T(hook ? 80 : 92) }, { t: "gap", h: S(14) }, { t: "line", text: small ?? "", size: T(hook ? 44 : 54), fill: hook ? EMBER : MUTED, bold: hook }];
    column(q, items, { y, max: textEnd - y });
    return done(q, box({ x: 0, y: top, w: W, h: H - top }, COAL) + m.svg, { x: 0, y: 0, w: W, h: top }, COAL, m.area);
  }
  if (!slot.text.length) return done(q, m.svg, full, COAL, m.area);
  if (slot.role === "hook") {
    const at = column(q, [{ t: "head", text: big, size: T(158), lines: 3, fill: "#ffffff", min: T(96) }, { t: "gap", h: S(14) }, { t: "line", text: small ?? "", size: T(46), fill: EMBER, bold: true }], { y: m.area.y + m.area.h + S(34), max: textEnd - m.area.y - m.area.h - S(34) });
    return done(q, `<rect x="0" y="0" width="${W}" height="${Math.round(at.end + S(300))}" fill="url(#g)"/>${m.svg}`, full, COAL, m.area, shade("g", true, scrim));
  }
  const at = column(q, [{ t: "head", text: big, size: T(136), lines: 2, fill: "#ffffff", min: T(80) }, { t: "gap", h: S(8) }, { t: "line", text: small ?? "", size: T(46), fill: "#ffffff" }], { yEnd: textEnd }), y = Math.round(at.y - S(280));
  return done(q, `<rect x="0" y="${y}" width="${W}" height="${H - y}" fill="url(#g)"/>${m.svg}`, full, COAL, m.area, shade("g", false, scrim));
}
/** All words a shot or picture shows, for the reviews. */
export const slotWords = (s: EditSlot): string[] => [...s.text, s.kicker ?? "", ...(s.facts ?? []).flat(), s.cta ?? ""].filter(Boolean);
