/** Setting words, numbers and the brand mark as SVG, pure: shared by both looks (overlay.ts: boxes, soft.ts: full pictures with soft edges). */
import fontWidths from "../../../brand/fonts/widths.json";
import type { LangId } from "../agents/content";

export const COAL = "#0e0e10", PAPER = "#efeeeb", INK = "#17140f", FIRE = "#ff4500", EMBER = "#ffb347", MUTED = "#bdb6ab", INK_SOFT = "#5d564c", FLAME = "#ff930f", NIGHT = "#0a0d12";
export interface Area { x: number; y: number; w: number; h: number }
export interface TextBox extends Area { lines: number; words: number; size: number; maxLines: number; onPhoto?: boolean; ink?: number }      // ink: how much of white's contrast the weakest colour in this box keeps (1 = white)
export interface Brandmark { uri: string; ratio: number; own: boolean }               // own: the owner's logo file, shown alone; else the bundled mark with the name beside it
export interface Look { logo?: Brandmark; scrim?: number }
export interface Layer { back: string; front: string; boxes: TextBox[]; photo: Area; ground: string; logo?: Area; steps?: string[]; shade?: string }                      // steps: the words one piece at a time, for a video that brings them in one after another; shade: the ground alone, without the brand

// ---------------------------------------------------------------- type
type Face = { family: string; weight: number; widths?: Record<string, number>; k: number; lh: number; caps: boolean };
const W8 = fontWidths as unknown as Record<string, Record<string, number>>, CJK = "Noto Sans CJK KR, Noto Sans CJK JP, Apple SD Gothic Neo, Hiragino Sans, Malgun Gothic, Yu Gothic, sans-serif";
export function face(lang: LangId, use: "head" | "text" | "bold"): Face {
  if (lang === "ar") return use === "head" ? { family: "Kraka Arabic", weight: 900, widths: W8.arHead, k: 0.78, lh: 1.42, caps: false } : { family: "Kraka Arabic", weight: use === "bold" ? 900 : 600, widths: use === "bold" ? W8.arHead : W8.arText, k: 1, lh: 1.45, caps: false };
  if (lang === "ko" || lang === "ja") return { family: CJK, weight: use === "text" ? 500 : 800, k: use === "head" ? 0.74 : 0.95, lh: use === "head" ? 1.24 : 1.3, caps: false };
  return use === "head" ? { family: "Kraka Display", weight: 400, widths: W8.head, k: 1, lh: 1.13, caps: true } : { family: "Kraka Text", weight: use === "bold" ? 700 : 500, widths: use === "bold" ? W8.bold : W8.text, k: 1, lh: 1.24, caps: false };
}
export function measure(t: string, size: number, f: Face): number { let w = 0; for (const c of t.replace(/[\u200e\u202b\u202c]/g, "")) w += f.widths?.[c] ?? (/[⺀-鿿가-힯＀-￯]/.test(c) ? 1 : c === " " || c === "\u00a0" ? 0.28 : 0.6); return w * size; }
/** Line breaks that use the fewest lines and keep them about equally long (no single word left over). */
export function breakLines(t: string, size: number, maxW: number, f: Face): string[] {
  const gaps = /[ \n]/.test(t), toks = gaps ? t.split(/[ \n]+/) : f.widths ? [t] : Array.from(t), join = gaps ? " " : "";      // a number and its unit are joined by a no-break space and stay together
  const run = (limit: number) => { const out: string[] = []; let cur = ""; for (const w of toks) { const next = cur ? cur + join + w : w; if (!cur || measure(next, size, f) <= limit) cur = next; else { out.push(cur); cur = w; } } if (cur) out.push(cur); return out; };
  const base = run(maxW), n = base.length; if (n < 2 || base.some((l) => measure(l, size, f) > maxW)) return base;
  let lo = maxW / n / 1.2, hi = maxW; for (let i = 0; i < 12; i++) { const mid = (lo + hi) / 2, r = run(mid); if (r.length <= n && r.every((l) => measure(l, size, f) <= maxW)) hi = mid; else lo = mid; }
  return run(hi);
}
export const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** Capitals for the headline face; units stay as they are written ("30 cm", "2–3 h"). */
export const cased = (t: string, f: Face, lang: LangId) => (!f.caps ? t : t.split(/(\s+)/).map((w, i, all) => (/^(h|cm|mm|kg|kcal)$/.test(w) && /\d/.test(all[i - 2] ?? "") ? w : w.toLocaleUpperCase(lang === "tr" ? "tr" : "en"))).join(""));

export interface Pen { parts: string[]; boxes: TextBox[]; lang: LangId; rtl: boolean; left: number; right: number; onPhoto: boolean; mid?: boolean; steps?: number[] }       // mid: centred; steps: where each piece starts in parts
export type Item =
  | { t: "head"; text: string; size: number; lines: number; fill: string; min?: number; accent?: string }                  // accent: the colour of the last line, when there are two or more
  | { t: "line"; text: string; size: number; fill: string; bold?: boolean; lines?: number; spaced?: boolean }   // spaced: small capitals, set wide
  | { t: "facts"; facts: [string, string][]; size: number; fill: string; soft: string; rule: string; rows?: boolean }
  | { t: "pills"; facts: [string, string][]; size: number; stack?: boolean; rows?: number }                         // outlined tags, value in bold
  | { t: "rule"; w: number; h: number; fill: string }
  | { t: "gap"; h: number };
/** Share of white's contrast a colour has on a dark ground; big letters need only two thirds of it (3:1 instead of 4.5:1). */
export const inkOf = (hex: string, big = false) => { const n = /^#([0-9a-f]{6})$/i.exec(hex)?.[1]; if (!n) return 1; const lin = (i: number) => { const x = parseInt(n.slice(i, i + 2), 16) / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return Math.min(1, ((0.2126 * lin(0) + 0.7152 * lin(2) + 0.0722 * lin(4) + 0.05) / 1.05) * (big ? 1.5 : 1)); };
export interface Laid { h: number; draw: (y: number) => void }

export function lay(pen: Pen, it: Item): Laid {
  const W = pen.right - pen.left, x = pen.mid ? (pen.left + pen.right) / 2 : pen.rtl ? pen.right : pen.left, anchor = pen.mid ? "middle" : pen.rtl ? "end" : "start", from = (w: number) => (pen.mid ? x - w / 2 : pen.rtl ? pen.right - w : pen.left), dir = pen.rtl ? ' direction="rtl"' : "";
  const put = (px: number, base: number, t: string, size: number, f: Face, fill: string, a: string = anchor, gap = 0) => pen.parts.push(`<text x="${px.toFixed(1)}" y="${base.toFixed(1)}" font-size="${size}" font-weight="${f.weight}" font-family="${f.family}" fill="${fill}" text-anchor="${a}"${gap ? ` letter-spacing="${gap.toFixed(1)}"` : ""}${dir}>${pen.rtl && /[\u0600-\u06ff]/.test(t) ? `\u202b${esc(t)}\u202c` : esc(t)}</text>`);      // the marks around Arabic keep a number at the right end of its line
  if (it.t === "gap") return { h: it.h, draw: () => undefined };
  if (it.t === "rule") return { h: it.h, draw: (y) => { pen.parts.push(`<rect x="${from(it.w).toFixed(1)}" y="${y.toFixed(1)}" width="${it.w}" height="${it.h}" rx="${it.h / 2}" fill="${it.fill}"/>`); } };
  if (it.t === "pills") {
    const v = face(pen.lang, "bold"), l = face(pen.lang, "text"), max = it.rows ?? 2; let facts = it.facts.slice(0, 3), size = it.size, rows: number[][] = [];
    const wide = (i: number) => measure(facts[i][0], size, v) + (facts[i][1] ? size * 0.36 + measure(facts[i][1], size, l) : 0) + size * 1.8, gap = () => size * 0.42;
    const flow = () => { rows = []; let w = 0; facts.forEach((_, i) => { const n = wide(i); if (!it.stack && rows.length && w + gap() + n <= W) { rows[rows.length - 1].push(i); w += gap() + n; } else { rows.push([i]); w = n; } }); return rows.length <= (it.stack ? 3 : max) && facts.every((_, i) => wide(i) <= W); };
    const least = Math.round(it.size * 0.84), shrink = () => { for (size = it.size; size > least && !flow(); ) size--; return flow(); };
    size = least; facts = facts.filter((_, i) => wide(i) <= W);                        // a tag that is too long for the frame is left out
    while (!shrink() && facts.length > 1) facts = facts.slice(0, -1);
    const rowH = Math.round(size * 1.95), s = size; return { h: facts.length ? rowH * rows.length + Math.round(gap()) * (rows.length - 1) : 0, draw: (y) => rows.forEach((row, n) => {
      const total = row.reduce((t, i) => t + wide(i), 0) + gap() * (row.length - 1), top = y + n * (rowH + Math.round(gap())); let cx = 0;
      for (const i of row) { const w = wide(i), left = pen.rtl ? from(total) + total - cx - w : from(total) + cx, a = measure(facts[i][0], s, v), base = top + rowH / 2 + s * 0.35;
        pen.steps?.push(pen.parts.length);
        pen.parts.push(`<rect x="${(left + 1.5).toFixed(1)}" y="${(top + 1.5).toFixed(1)}" width="${(w - 3).toFixed(1)}" height="${rowH - 3}" rx="${((rowH - 3) / 2).toFixed(1)}" fill="rgba(10,13,18,.45)" stroke="${FLAME}" stroke-width="${Math.max(2, s * 0.07).toFixed(1)}"/>`);
        put(pen.rtl ? left + w - s * 0.9 : left + s * 0.9, base, facts[i][0], s, v, "#ffffff", pen.rtl ? "end" : "start"); if (facts[i][1]) put(pen.rtl ? left + w - s * 1.26 - a : left + s * 1.26 + a, base, facts[i][1], s, l, "#ffffff", pen.rtl ? "end" : "start");
        pen.boxes.push({ x: left, y: top, w, h: rowH, lines: 1, words: facts[i].join(" ").split(/\s+/).length, size: s, maxLines: 1, onPhoto: pen.onPhoto }); cx += w + gap(); } }) };
  }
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
  const f = face(pen.lang, it.t === "head" ? "head" : it.bold ? "bold" : "text"), max = it.lines ?? 1, airy = it.t === "line" && !!it.spaced && face(pen.lang, "head").caps, text = it.t === "head" ? cased(it.text, f, pen.lang) : airy ? it.text.toLocaleUpperCase(pen.lang === "tr" ? "tr" : "en") : it.text;
  const wide = (l: string, s: number) => measure(l, s, f) + (airy ? s * 0.14 * (l.length - 1) : 0), room = (s: number) => (airy ? W / (1 + (0.14 * text.length * s) / Math.max(1, measure(text, s, f))) : W);
  let size = Math.round(it.size * f.k), lines = breakLines(text, size, room(size), f); const min = Math.round(((it.t === "head" ? it.min : undefined) ?? it.size * (airy ? 0.88 : 0.6)) * f.k);
  while ((lines.length > max || lines.some((l) => wide(l, size) > W)) && size > min) { size = Math.max(min, Math.floor(size * 0.95)); lines = breakLines(text, size, room(size), f); }
  // a headline that needs one line less when it is a little smaller gets a little smaller
  if (it.t === "head" && it.accent && lines.length > 1) for (let s = size - 2; s >= Math.max(min, size * 0.86); s -= 2) { const l = breakLines(text, s, W, f); if (l.length < lines.length && (l.length > 1 || lines.length > 2)) { size = s; lines = l; break; } }
  const lh = size * f.lh, h = Math.round(lh * lines.length), up = it.t === "head" && f.caps ? 1.0 : 0.92;
  return { h, draw: (y) => { if (!text) return; const two = it.t === "head" && it.accent && lines.length > 1 ? it.accent : undefined; lines.forEach((l, i) => put(x + (airy && pen.mid ? size * 0.07 : 0), y + lh * i + size * up, l, size, f, two && i === lines.length - 1 ? two : it.fill, anchor, airy ? size * 0.14 : 0)); const w = Math.max(...lines.map((l) => wide(l, size))); pen.boxes.push({ x: from(w), y, w, h, lines: lines.length, words: text.split(/\s+/).length, size, maxLines: max, onPhoto: pen.onPhoto, ink: Math.min(inkOf(it.fill, it.t === "head"), two ? inkOf(two, true) : 1) }); } };
}
/** A column of items from the top (y) or ending at the bottom (yEnd), never taller than max: all of it gets a little smaller instead. */
export function column(pen: Pen, items: Item[], at: ({ y: number } | { yEnd: number }) & { max?: number }): { y: number; end: number } {
  const scaled = (k: number): Item[] => (k === 1 ? items : items.map((i) => (i.t === "gap" ? { ...i, h: Math.round(i.h * k) } : i.t === "rule" ? i : { ...i, size: Math.round(i.size * k), ...(i.t === "head" && i.min ? { min: Math.round(i.min * k) } : {}) })));
  let laid: Laid[] = [], h = 0; for (let k = 1; k > 0.6; k -= 0.04) { laid = scaled(k).map((i) => lay(pen, i)); h = laid.reduce((s, l) => s + l.h, 0); if (!at.max || h <= at.max) break; }
  let y = "y" in at ? at.y : at.yEnd - h; const start = y; laid.forEach((l, i) => { if (items[i].t !== "pills") pen.steps?.push(pen.parts.length); l.draw(y); y += l.h; }); return { y: start, end: y };
}

// ---------------------------------------------------------------- brand
/** The brand: the mark, and beside it the name (white and fire). The owner's own logo file is shown alone. */
export function brandmark(look: Look, o: { x: number; y: number; h: number; rtl: boolean; ink: string; name: boolean; mid?: boolean }): { svg: string; area: Area } {
  const L = look.logo, w = L ? Math.min(o.h * 4, o.h * (L.ratio || 1)) : 0, size = Math.round(o.h * 0.74), f = face("en", "head"), named = o.name && !L?.own, tw = named ? measure("KRAKACOAL", size, f) : 0, gap = L && named ? o.h * 0.26 : 0, total = w + gap + tw, x = o.mid ? o.x - total / 2 : o.rtl ? o.x - total : o.x;
  const mark = L ? `<image x="${x.toFixed(1)}" y="${o.y}" width="${w.toFixed(1)}" height="${o.h}" href="${L.uri}"/>` : "";
  const name = named ? `<text x="${(x + w + gap).toFixed(1)}" y="${(o.y + o.h * 0.82).toFixed(1)}" font-family="${f.family}" font-size="${size}" fill="${o.ink}">KRAKA<tspan fill="${FIRE}">COAL</tspan></text>` : "";
  return { svg: mark + name, area: { x, y: o.y, w: total, h: o.h } };
}
export const svg = (W: number, H: number, body: string, defs = "") => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${defs ? `<defs>${defs}</defs>` : ""}${body}</svg>`;
