/** Text overlays and the end card as SVG, pure: shared by the renderer and the Editor's checks (text inside the safe zone, lines, words). */
import { platformById, LANGS, wrap } from "../agents/content";
import { STYLE } from "./edit";
import type { EditPlan, EditSlot } from "./types";

export const FONT = "Inter, Helvetica Neue, Helvetica, Arial, Noto Sans, Geeza Pro, Noto Sans Arabic, DejaVu Sans, Noto Sans CJK JP, Apple SD Gothic Neo, sans-serif";
export const EMBER = "#ff8a1f", INK = "#14100d";
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export interface TextBox { x: number; y: number; w: number; h: number; lines: number; words: number; size: number; maxLines?: number }
/** Transparent overlay with the slot's words, inside the safe zone, on a soft shadow (no boxes, no glow, no emoji). Returns the SVG and where the text sits. */
export function overlaySvg(plan: EditPlan, slot: EditSlot): { svg: string; boxes: TextBox[] } {
  const p = platformById(plan.platform), W = plan.w, H = plan.h, rtl = !!LANGS.find((l) => l.id === plan.lang)?.rtl, scale = plan.params.textScale || 1;
  const pad = Math.round(W * (W > H ? 0.06 : 0.08)), maxW = (W > H ? W * 0.62 : W) - 2 * pad - (slot.role === "hook" ? logoSize(W, H) + pad / 2 : 0), x = rtl ? W - pad : pad, anchor = rtl ? "end" : "start";   // the top corner holds the logo
  const top = p.safeTop + Math.round((H - p.safeTop - p.safeBottom) * 0.06), bottom = H - p.safeBottom - Math.round(H * 0.03);
  const parts: string[] = [], boxes: TextBox[] = [], dir = rtl ? ' direction="rtl"' : "";
  const block = (texts: string[], size: number, weight: number, y0: number, fromBottom: boolean) => {
    // a long line gets a little smaller rather than losing words: down to 75% of the size before anything is cut
    let all = texts.flatMap((t) => wrap(t, size, maxW));
    for (let k = 0; k < 3 && all.length > STYLE.maxLines; k++) { size = Math.round(size * 0.9); all = texts.flatMap((t) => wrap(t, size, maxW)); }
    const lines = all.slice(0, STYLE.maxLines), lh = size * 1.18, h = lines.length * lh; if (!lines.length) return;
    const y = fromBottom ? y0 - h : y0;
    // the shadow runs to the edge of the frame, so it never shows a hard line
    if (fromBottom) parts.push(`<rect x="0" y="${y - size * 2}" width="${W}" height="${H - (y - size * 2)}" fill="url(#scrimB)"/>`);
    else parts.push(`<rect x="0" y="0" width="${W}" height="${y + h + size * 2}" fill="url(#scrimT)"/>`);
    if (!fromBottom) parts.push(`<rect x="${rtl ? W - pad - 64 : pad}" y="${y - size * 0.55}" width="64" height="${Math.max(5, Math.round(size * 0.08))}" fill="${EMBER}"/>`);
    lines.forEach((l, i) => parts.push(`<text x="${x}" y="${y + lh * i + size * 0.92}" font-size="${size}" font-weight="${weight}" fill="#ffffff" text-anchor="${anchor}"${dir} font-family="${FONT}">${esc(l)}</text>`));
    boxes.push({ x: rtl ? W - pad - maxW : pad, y, w: maxW, h, lines: lines.length, words: lines.join(" ").split(/\s+/).filter((w) => w !== "·").length, size });
  };
  const big = Math.round(Math.min(W, H) * (W > H ? 0.062 : 0.074) * scale), small = Math.round(Math.min(W, H) * (W > H ? 0.045 : 0.054) * scale);
  if (slot.role === "hook") block(slot.text, big, 800, top, false); else if (slot.text.length) block(slot.text, small, 700, bottom, true);
  const defs = `<defs><linearGradient id="scrimT" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0.55"/><stop offset="0.6" stop-color="#000" stop-opacity="0.3"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient><linearGradient id="scrimB" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#000" stop-opacity="0.6"/><stop offset="0.6" stop-color="#000" stop-opacity="0.3"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient></defs>`;
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${defs}${parts.join("")}</svg>`, boxes };
}
/** The brand mark's size and place: a small square in the top corner opposite the text, inside the safe zone. */
export const logoSize = (W: number, H: number) => Math.round(Math.min(W, H) * 0.1);
export function logoSpot(plan: Pick<EditPlan, "platform" | "w" | "h" | "lang">) {
  const p = platformById(plan.platform), W = plan.w, H = plan.h, size = logoSize(W, H), pad = Math.round(W * (W > H ? 0.04 : 0.05)), rtl = !!LANGS.find((l) => l.id === plan.lang)?.rtl;
  return { size, x: rtl ? pad : W - pad - size, y: p.safeTop + Math.round(pad / 2) };
}

/** Text scene: the words alone on the brand's dark colour, big and centred, first line white and the rest in ember, held long enough to read. */
export function cardSvg(plan: EditPlan, slot: EditSlot): { svg: string; boxes: TextBox[] } {
  const p = platformById(plan.platform), W = plan.w, H = plan.h, rtl = !!LANGS.find((l) => l.id === plan.lang)?.rtl, dir = rtl ? ' direction="rtl"' : "";
  const maxW = W * 0.84, parts = slot.text.flatMap((t) => t.split(/\s+·\s+/));   // "Low ash · long burn" reads better as two lines than wrapped at the dot
  let size = Math.round(Math.min(W, H) * (W > H ? 0.075 : 0.092) * (plan.params.textScale || 1));
  const lay = () => parts.flatMap((t, i) => wrap(t, size, maxW).map((l) => ({ l, ember: i > 0 })));
  let all = lay();
  for (let k = 0; k < 3 && all.length > STYLE.cardLines; k++) { size = Math.round(size * 0.9); all = lay(); }   // a text scene may use three lines, never more
  const lines = all.slice(0, STYLE.cardLines), lh = size * 1.16;
  if (lines.length === 1) lines[0].ember = false;
  const mid = p.safeTop + (H - p.safeTop - p.safeBottom) / 2, h = lines.length * lh, y0 = mid - h / 2;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${INK}"/>`
    + `<rect x="${W / 2 - 50}" y="${y0 - size * 0.9}" width="100" height="${Math.max(6, Math.round(size * 0.09))}" fill="${EMBER}"/>`
    + lines.map((x, i) => `<text x="${W / 2}" y="${y0 + lh * i + size * 0.9}" font-size="${size}" font-weight="800" fill="${x.ember ? EMBER : "#ffffff"}" text-anchor="middle"${dir} font-family="${FONT}">${esc(x.l)}</text>`).join("") + `</svg>`;
  return { svg, boxes: [{ x: (W - maxW) / 2, y: y0, w: maxW, h, lines: lines.length, words: lines.map((x) => x.l).join(" ").split(/\s+/).length, size, maxLines: STYLE.cardLines }] };
}

/** End card: brand name, call to action and website on the brand's dark colour. */
export function endCardSvg(plan: EditPlan, slot: EditSlot): { svg: string; boxes: TextBox[] } {
  const p = platformById(plan.platform), W = plan.w, H = plan.h, rtl = !!LANGS.find((l) => l.id === plan.lang)?.rtl, dir = rtl ? ' direction="rtl"' : "";
  const mid = p.safeTop + (H - p.safeTop - p.safeBottom) / 2, s = Math.round(Math.min(W, H) * 0.075), c = Math.round(s * 0.55), [cta, site] = slot.text;
  const ctaW = Math.min(W * 0.8, wrap(cta, c, W)[0].length * c * 0.62 + c * 2.6), ctaH = c * 2.1;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="${INK}"/>`
    + `<rect x="${W / 2 - 40}" y="${mid - s * 1.9}" width="80" height="6" fill="${EMBER}"/>`
    + `<text x="${W / 2}" y="${mid - s * 0.45}" font-size="${s}" font-weight="800" fill="#fff" text-anchor="middle" font-family="${FONT}">KrakaCoal</text>`
    + `<rect x="${W / 2 - ctaW / 2}" y="${mid + s * 0.25}" width="${ctaW}" height="${ctaH}" rx="${ctaH / 2}" fill="${EMBER}"/>`
    + `<text x="${W / 2}" y="${mid + s * 0.25 + ctaH * 0.66}" font-size="${c}" font-weight="800" fill="${INK}" text-anchor="middle"${dir} font-family="${FONT}">${esc(cta)}</text>`
    + `<text x="${W / 2}" y="${mid + s * 0.25 + ctaH + c * 1.7}" font-size="${Math.round(c * 0.8)}" font-weight="600" fill="#e8e0d8" text-anchor="middle" font-family="${FONT}">${esc((site ?? "").replace(/^KrakaCoal · /, ""))}</text></svg>`;
  return { svg, boxes: [{ x: W / 2 - ctaW / 2, y: mid - s * 1.9, w: ctaW, h: s * 2.4 + ctaH + c * 2, lines: 1, words: cta.split(/\s+/).length, size: c }] };
}

