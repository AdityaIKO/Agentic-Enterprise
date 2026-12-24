/** Colour, kept honest: a light lift for dark footage and one repair. Phone sensors see the infrared of glowing charcoal and record it as pink or magenta;
 *  the eye sees orange. Only that glow is turned back; the charcoal, hands, boxes and everything else keep the colour they were filmed in.
 *  The same function is used for photos (per pixel) and for clips (as a lookup table for ffmpeg), so a photo and a clip of one product match. */
export interface Tone { glow: boolean; lift: number }                                  // lift: -0.12 to 0.12, from the owner's "brighter" and "darker"
const step = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** One colour in, one out (0 to 1). */
export function tone(r: number, g: number, b: number, t: Tone): [number, number, number] {
  if (t.glow) {
    const v = Math.max(r, g, b), lo = Math.min(r, g, b), d = v - lo, s = v ? d / v : 0;
    if (r === v && d > 0) {
      let h = (60 * ((g - b) / d) + 360) % 360; if (h < 60) h += 360;                   // reds run from 300 (magenta) over 360 (red) to 420 (yellow)
      const w = step(0.16, 0.36, s) * step(0.2, 0.4, v) * step(300, 325, h) * (1 - step(368, 376, h));
      if (w > 0) { const to = 371 + 9 * step(0.8, 1, v), hue = h + (to - h) * 0.85 * w, x = ((hue - 360) / 60 + 6) % 6, p = v * (1 - s), f = x - Math.floor(x); [r, g, b] = x >= 5 ? [v, p, v * (1 - s * f)] : [v, v * (1 - s * (1 - f)), p]; }
    }
  }
  if (t.lift) { const k = 1 / (1 + t.lift * 2.4); r = r ** k; g = g ** k; b = b ** k; }
  return [r, g, b];
}
/** Share of pixels that glow pink: 0.03 and more on a product, ember or burn shot means the camera got the ember colour wrong. */
export function pinkGlow(px: Uint8Array | Buffer, channels: number): number {
  let n = 0, hit = 0; for (let i = 0; i + 2 < px.length; i += channels * 7) { const r = px[i], g = px[i + 1], b = px[i + 2], v = Math.max(r, g, b), d = v - Math.min(r, g, b); n++; if (r === v && v > 130 && d / v > 0.4 && b - g > d * 0.12) hit++; }
  return n ? hit / n : 0;
}
export function toneBuffer(px: Buffer, channels: number, t: Tone): Buffer {
  if (!t.glow && !t.lift) return px;
  const memo = new Map<number, number>();                                              // neighbouring pixels repeat colours; 6 bits per channel are enough to find them again
  for (let i = 0; i + 2 < px.length; i += channels) {
    const r = px[i], g = px[i + 1], b = px[i + 2], key = (r << 16) | (g << 8) | b; let o = memo.get(key);
    if (o === undefined) { const [x, y, z] = tone(r / 255, g / 255, b / 255, t); o = (Math.round(x * 255) << 16) | (Math.round(y * 255) << 8) | Math.round(z * 255); if (memo.size < 400000) memo.set(key, o); }
    px[i] = o >> 16; px[i + 1] = (o >> 8) & 255; px[i + 2] = o & 255;
  }
  return px;
}
/** The same as a .cube table for ffmpeg's lut3d. */
export function cube(t: Tone, n = 33): string {
  const out = [`LUT_3D_SIZE ${n}`]; for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) out.push(tone(r / (n - 1), g / (n - 1), b / (n - 1), t).map((x) => Math.min(1, Math.max(0, x)).toFixed(5)).join(" "));
  return out.join("\n") + "\n";
}
/** Contrast (WCAG ratio) of white against the brightest tenth of a patch: what a reader meets in the worst spot behind the words. */
export function whiteContrast(px: Uint8Array | Buffer, channels: number): number {
  const l: number[] = [], lin = (c: number) => { const x = c / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  for (let i = 0; i + 2 < px.length; i += channels * 11) l.push(0.2126 * lin(px[i]) + 0.7152 * lin(px[i + 1]) + 0.0722 * lin(px[i + 2])); if (!l.length) return 21;
  l.sort((a, b) => a - b); return +(1.05 / (l[Math.floor(l.length * 0.9)] + 0.05)).toFixed(2);
}
