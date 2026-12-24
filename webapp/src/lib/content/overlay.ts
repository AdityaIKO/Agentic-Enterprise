/** Layouts of every picture and video shot as SVG, pure: shared by the renderer and the reviews (text inside the safe zone, size, lines, words).
 *  House style: the owner's photo or clip stays clean and undistorted; the words sit beside it on a plain panel in the brand's coal or paper colour, or on
 *  the calm end of a full photo. Two typefaces, one accent colour, no stickers, glows, fake buttons, emoji or black text slides.
 *  "back" holds what stands still (panel, shade, brand), "front" the words, so a video can bring the words in without moving anything else. */
import fontWidths from "../../../brand/fonts/widths.json";
import { platformById, LANGS, type LangId } from "../agents/content";
import type { EditPlan, EditSlot } from "./types";

export const COAL = "#0e0e10", PAPER = "#efeeeb", INK = "#17140f", FIRE = "#ff4500", EMBER = "#ffb347", MUTED = "#bdb6ab", INK_SOFT = "#5d564c";
export interface Area { x: number; y: number; w: number; h: number }
export interface TextBox extends Area { lines: number; words: number; size: number; maxLines: number; onPhoto?: boolean }
export interface Brandmark { uri: string; ratio: number; own: boolean }               // own: the owner's logo file, shown alone; else the bundled mark with the name beside it
export interface Look { logo?: Brandmark; scrim?: number }
export interface Layer { back: string; front: string; boxes: TextBox[]; photo: Area; ground: string; logo?: Area }

// ---------------------------------------------------------------- type
type Face = { family: string; weight: number; widths?: Record<string, number>; k: number; lh: number; caps: boolean };
const W8 = fontWidths as unknown as Record<string, Record<string, number>>, CJK = "Noto Sans CJK KR, Noto Sans CJK JP, Apple SD Gothic Neo, Hiragino Sans, Malgun Gothic, Yu Gothic, sans-serif";
function face(lang: LangId, use: "head" | "text" | "bold"): Face {
  if (lang === "ar") return use === "head" ? { family: "Kraka Arabic", weight: 900, widths: W8.arHead, k: 0.78, lh: 1.42, caps: false } : { family: "Kraka Arabic", weight: use === "bold" ? 900 : 600, widths: use === "bold" ? W8.arHead : W8.arText, k: 1, lh: 1.45, caps: false };
  if (lang === "ko" || lang === "ja") return { family: CJK, weight: use === "text" ? 500 : 800, k: use === "head" ? 0.74 : 0.95, lh: use === "head" ? 1.24 : 1.3, caps: false };
  return use === "head" ? { family: "Kraka Display", weight: 400, widths: W8.head, k: 1, lh: 1.13, caps: true } : { family: "Kraka Text", weight: use === "bold" ? 700 : 500, widths: use === "bold" ? W8.bold : W8.text, k: 1, lh: 1.24, caps: false };
}
export function measure(t: string, size: number, f: Face): number { let w = 0; for (const c of t.replace(/\u200e/g, "")) w += f.widths?.[c] ?? (/[⺀-鿿가-힯＀-￯]/.test(c) ? 1 : c === " " || c === "\u00a0" ? 0.28 : 0.6); return w * size; }
/** Line breaks that use the fewest lines and keep them about equally long (no single word left over). */
export function breakLines(t: string, size: number, maxW: number, f: Face): string[] {
  const gaps = /[ \n]/.test(t), toks = gaps ? t.split(/[ \n]+/) : f.widths ? [t] : Array.from(t), join = gaps ? " " : "";      // a number and its unit are joined by a no-break space and stay together
  const run = (limit: number) => { const out: string[] = []; let cur = ""; for (const w of toks) { const next = cur ? cur + join + w : w; if (!cur || measure(next, size, f) <= limit) cur = next; else { out.push(cur); cur = w; } } if (cur) out.push(cur); return out; };
  const base = run(maxW), n = base.length; if (n < 2 || base.some((l) => measure(l, size, f) > maxW)) return base;
  let lo = maxW / n / 1.2, hi = maxW; for (let i = 0; i < 12; i++) { const mid = (lo + hi) / 2, r = run(mid); if (r.length <= n && r.every((l) => measure(l, size, f) <= maxW)) hi = mid; else lo = mid; }
  return run(hi);
}
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** Capitals for the headline face; units stay as they are written ("30 cm", "2–3 h"). */
const cased = (t: string, f: Face, lang: LangId) => (!f.caps ? t : t.split(/(\s+)/).map((w, i, all) => (/^(h|cm|mm|kg|kcal)$/.test(w) && /\d/.test(all[i - 2] ?? "") ? w : w.toLocaleUpperCase(lang === "tr" ? "tr" : "en"))).join(""));

interface Pen { parts: string[]; boxes: TextBox[]; lang: LangId; rtl: boolean; left: number; right: number; onPhoto: boolean }
type Item =
  | { t: "head"; text: string; size: number; lines: number; fill: string; min?: number }
  | { t: "line"; text: string; size: number; fill: string; bold?: boolean; lines?: number }
  | { t: "facts"; facts: [string, string][]; size: number; fill: string; soft: string; rule: string; rows?: boolean }
  | { t: "gap"; h: number };
interface Laid { h: number; draw: (y: number) => void }

function lay(pen: Pen, it: Item): Laid {
  const W = pen.right - pen.left, x = pen.rtl ? pen.right : pen.left, anchor = pen.rtl ? "end" : "start", dir = pen.rtl ? ' direction="rtl"' : "";
  const put = (px: number, base: number, t: string, size: number, f: Face, fill: string, a: string = anchor) => pen.parts.push(`<text x="${px.toFixed(1)}" y="${base.toFixed(1)}" font-size="${size}" font-weight="${f.weight}" font-family="${f.family}" fill="${fill}" text-anchor="${a}"${dir}>${esc(t)}</text>`);
  if (it.t === "gap") return { h: it.h, draw: () => undefined };
  if (it.t === "facts") {
    const v = face(pen.lang, "bold"), l = face(pen.lang, "text"); let facts = it.facts.slice(0, 3), size = it.size;
    if (it.rows) {                                                                     // a page of a spec sheet: name on one side, value on the other
      const rowH = Math.round(size * 1.72); return { h: rowH * facts.length, draw: (y) => facts.forEach(([val, name], i) => {
        const base = y + rowH * i + rowH * 0.66; pen.parts.push(`<rect x="${pen.left}" y="${(y + rowH * i).toFixed(1)}" width="${W}" height="2" fill="${it.rule}"/>`);
        put(pen.rtl ? pen.right : pen.left, base, name[0].toLocaleUpperCase() + name.slice(1), Math.round(size * 0.86), l, it.soft); put(pen.rtl ? pen.left : pen.right, base, val, size, v, it.fill, pen.rtl ? "start" : "end");
        pen.boxes.push({ x: pen.left, y: y + rowH * i, w: W, h: rowH, lines: 1, words: 4, size: Math.round(size * 0.86), maxLines: 1, onPhoto: pen.onPhoto }); }) };
    }
    const fits = () => facts.reduce((s, [a, b]) => s + Math.max(measure(a, size, v), measure(b, size * 0.62, l)) + size * 1.1, -size * 1.1) <= W;
    while (!fits() && size > it.size * 0.78) size = Math.round(size * 0.95);
    while (!fits() && facts.length > 1) { facts = facts.slice(0, -1); size = it.size; while (!fits() && size > it.size * 0.78) size = Math.round(size * 0.95); }
    const small = Math.round(size * 0.62), h = Math.round(size * v.lh + small * l.lh);
    return { h, draw: (y) => { let cx = 0; facts.forEach(([a, b], i) => {
      const w = Math.max(measure(a, size, v), measure(b, small, l)), px = pen.rtl ? pen.right - cx : pen.left + cx;
      if (i) pen.parts.push(`<rect x="${(pen.rtl ? px + size * 0.55 : px - size * 0.55).toFixed(1)}" y="${(y + size * 0.18).toFixed(1)}" width="2" height="${(h - size * 0.3).toFixed(1)}" fill="${it.rule}"/>`);
      put(px, y + size * 0.96, a, size, v, it.fill); put(px, y + size * v.lh + small * 0.92, b, small, l, it.soft); cx += w + size * 1.1; });
      pen.boxes.push({ x: pen.rtl ? pen.right - cx : pen.left, y, w: cx - size * 1.1, h, lines: 1, words: 0, size: small, maxLines: 2, onPhoto: pen.onPhoto }); } };
  }
  const f = face(pen.lang, it.t === "head" ? "head" : it.bold ? "bold" : "text"), max = it.lines ?? 1, text = it.t === "head" ? cased(it.text, f, pen.lang) : it.text;
  let size = Math.round(it.size * f.k), lines = breakLines(text, size, W, f); const min = Math.round(((it.t === "head" ? it.min : undefined) ?? it.size * 0.6) * f.k);
  while ((lines.length > max || lines.some((l) => measure(l, size, f) > W)) && size > min) { size = Math.max(min, Math.floor(size * 0.95)); lines = breakLines(text, size, W, f); }
  const lh = size * f.lh, h = Math.round(lh * lines.length), up = it.t === "head" && f.caps ? 1.0 : 0.92;
  return { h, draw: (y) => { lines.forEach((l, i) => put(x, y + lh * i + size * up, l, size, f, it.fill)); const w = Math.max(...lines.map((l) => measure(l, size, f))); pen.boxes.push({ x: pen.rtl ? pen.right - w : pen.left, y, w, h, lines: lines.length, words: text.split(/\s+/).length, size, maxLines: max, onPhoto: pen.onPhoto }); } };
}
/** A column of items from the top (y) or ending at the bottom (yEnd), never taller than max: all of it gets a little smaller instead. */
function column(pen: Pen, items: Item[], at: ({ y: number } | { yEnd: number }) & { max?: number }): { y: number; end: number } {
  const scaled = (k: number): Item[] => (k === 1 ? items : items.map((i) => (i.t === "gap" ? { ...i, h: Math.round(i.h * k) } : { ...i, size: Math.round(i.size * k), ...(i.t === "head" && i.min ? { min: Math.round(i.min * k) } : {}) })));
  let laid: Laid[] = [], h = 0; for (let k = 1; k > 0.6; k -= 0.04) { laid = scaled(k).map((i) => lay(pen, i)); h = laid.reduce((s, l) => s + l.h, 0); if (!at.max || h <= at.max) break; }
  let y = "y" in at ? at.y : at.yEnd - h; const start = y; for (const l of laid) { l.draw(y); y += l.h; } return { y: start, end: y };
}

// ---------------------------------------------------------------- brand
/** The brand: the mark, and beside it the name (white and fire). The owner's own logo file is shown alone. */
function brandmark(look: Look, o: { x: number; y: number; h: number; rtl: boolean; ink: string; name: boolean }): { svg: string; area: Area } {
  const L = look.logo, w = L ? Math.min(o.h * 4, o.h * (L.ratio || 1)) : 0, size = Math.round(o.h * 0.74), f = face("en", "head"), named = o.name && !L?.own, tw = named ? measure("KRAKACOAL", size, f) : 0, gap = L && named ? o.h * 0.26 : 0, total = w + gap + tw, x = o.rtl ? o.x - total : o.x;
  const mark = L ? `<image x="${x.toFixed(1)}" y="${o.y}" width="${w.toFixed(1)}" height="${o.h}" href="${L.uri}"/>` : "";
  const name = named ? `<text x="${(x + w + gap).toFixed(1)}" y="${(o.y + o.h * 0.82).toFixed(1)}" font-family="${f.family}" font-size="${size}" fill="${o.ink}">KRAKA<tspan fill="${FIRE}">COAL</tspan></text>` : "";
  return { svg: mark + name, area: { x, y: o.y, w: total, h: o.h } };
}

// ---------------------------------------------------------------- the layouts
export type ImageLayout = "panel" | "paper" | "photo";
const svg = (W: number, H: number, body: string, defs = "") => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${defs ? `<defs>${defs}</defs>` : ""}${body}</svg>`;
const shade = (id: string, down: boolean, k: number) => `<linearGradient id="${id}" x1="0" y1="${down ? 0 : 1}" x2="0" y2="${down ? 1 : 0}"><stop offset="0" stop-color="${COAL}" stop-opacity="${Math.min(1, 0.9 * k).toFixed(2)}"/><stop offset="0.55" stop-color="${COAL}" stop-opacity="${Math.min(1, 0.7 * k).toFixed(2)}"/><stop offset="1" stop-color="${COAL}" stop-opacity="0"/></linearGradient>`;

/** Where the footage of a shot goes, and everything around and on it. */
export function layout(plan: EditPlan, slot: EditSlot, look: Look = {}): Layer {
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
