/** Renders an edit plan to a file and measures it. Server only. The layout comes from overlay.ts as SVG and is drawn with the brand's own fonts (bundled, so
 *  the result is the same on every computer); video is cut and encoded with ffmpeg, pictures are cropped with sharp. Nothing is generated or retouched. */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { Resvg } from "@resvg/resvg-js";
import { ffmpeg, frameAt, probe, mediaPath, dirs, ensureDirs, rel } from "./media";
import { layout, type Area, type Brandmark, type Layer, type Look } from "./overlay";
import { cube, pinkGlow, toneBuffer, whiteContrast, type Tone } from "./grade";
import { STYLE } from "./edit";
import type { ContentAsset, EditPlan, EditSlot, Measured, Render } from "./types";

const FONTS = path.join(process.cwd(), "brand", "fonts"), fontFiles = ["KrakaDisplay.ttf", "KrakaText-500.ttf", "KrakaText-700.ttf", "KrakaArabic-600.ttf", "KrakaArabic-900.ttf"].map((f) => path.join(FONTS, f));
/** SVG to PNG. System fonts are loaded only for Korean and Japanese, which are too large to bundle. */
export const png = (svg: string) => Buffer.from(new Resvg(svg, { font: { fontFiles, loadSystemFonts: /[⺀-鿿가-힯]/.test(svg), defaultFontFamily: "Kraka Text" }, fitTo: { mode: "original" } }).render().asPng());

/** The drawn ground with a trace of grain, too fine to see: without it a dark gradient turns into visible rings and stripes once an app compresses it again. */
export async function grained(svg: string): Promise<Buffer> {
  const { data, info } = await sharp(png(svg)).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); let r = 20270101;
  for (let i = 0; i < data.length; i += 4) { r = (Math.imul(r, 1664525) + 1013904223) | 0; if (data[i + 3] < 40) continue; const n = (((r >>> 24) & 7) + ((r >>> 16) & 7) - 7) * 0.7; for (let c = 0; c < 3; c++) data[i + c] = Math.max(0, Math.min(255, Math.round(data[i + c] + n))); }
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png({ compressionLevel: 1 }).toBuffer();
}

/** The one sound format everything has, said at every step: ffmpeg 6, which Macs with an Apple chip get, stops when silence or the last step leaves it open. */
const SOUND = "aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo";
const even = (n: number) => Math.round(n / 2) * 2;
/** Measures a finished video: length, loudness (LUFS), seconds of black, size. */
export async function measureVideo(file: string, plan: EditPlan): Promise<Measured> {
  const [pr, loud, black] = await Promise.all([probe(file), ffmpeg(["-i", file, "-af", "ebur128", "-vn", "-f", "null", "-"]).catch(() => ""), ffmpeg(["-i", file, "-vf", "scale=270:-2,blackdetect=d=0.1:pix_th=0.03", "-an", "-f", "null", "-"]).catch(() => "")]);
  const lufs = [...loud.matchAll(/I:\s*(-?[\d.]+) LUFS/g)].pop(), blackSec = [...black.matchAll(/black_duration:([\d.]+)/g)].reduce((s, m) => s + +m[1], 0);
  return { duration: pr.duration, loudness: lufs ? +lufs[1] : undefined, blackSec: +blackSec.toFixed(2), bytes: fs.statSync(file).size, w: pr.w ?? plan.w, h: pr.h ?? plan.h, hasAudio: pr.hasAudio };
}

/** The brand mark file: the one set in the studio settings, else the bundled logomark, else none. */
export function logoFile(setting?: string): string | undefined {
  const own = setting ? mediaPath(setting) : undefined, bundled = path.join(process.cwd(), "public", "brand", "logomark.png");
  return own && fs.existsSync(own) ? own : fs.existsSync(bundled) ? bundled : undefined;
}
export async function brandOf(file: string | undefined): Promise<Brandmark | undefined> {
  if (!file) return undefined; const img = sharp(file).trim().resize({ height: 240, withoutEnlargement: true }).png(), { data, info } = await img.toBuffer({ resolveWithObject: true });
  return { uri: `data:image/png;base64,${data.toString("base64")}`, ratio: info.width / info.height, own: !file.endsWith(path.join("public", "brand", "logomark.png")) };
}

const GLOWS = ["product", "ember", "burn-test"];
/** Whether this file shows embers that the camera recorded as pink. */
async function toneFor(a: ContentAsset | undefined, frame: Buffer | undefined, params: EditPlan["params"]): Promise<Tone> {
  const lift = params.brightness || 0; if (!a || !frame || params.glow === false || !GLOWS.includes(a.shot)) return { glow: false, lift };
  const { data, info } = await sharp(frame, { failOn: "none" }).resize(240, 240, { fit: "inside" }).removeAlpha().raw().toBuffer({ resolveWithObject: true }); return { glow: pinkGlow(data, info.channels) > 0.03, lift };
}
export const toneOf = async (a: ContentAsset, at: number, params: EditPlan["params"]) => toneFor(a, await grab(a, at).catch(() => undefined), params);
/** A photo or frame cut to an area, in natural colour. Returns how much it was enlarged. */
async function fitPhoto(src: Buffer | string, area: Area, t: Tone, o: { whole?: boolean; ground?: string } = {}) {
  const meta = await sharp(src, { failOn: "none" }).metadata(), turned = (meta.orientation ?? 1) >= 5, w = (turned ? meta.height : meta.width) ?? area.w, h = (turned ? meta.width : meta.height) ?? area.h, k = o.whole ? Math.min(area.w / w, area.h / h) : Math.max(area.w / w, area.h / h);
  let img = sharp(src, { failOn: "none" }).rotate().resize(area.w, area.h, o.whole ? { fit: "contain", background: o.ground } : { fit: "cover", position: sharp.strategy.attention, kernel: "lanczos3" }).removeAlpha();
  if (k > 1.05) img = img.sharpen({ sigma: 0.7, m1: 0.6, m2: 1.2 });
  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true }); return { crop: { x: Math.abs(info.cropOffsetLeft ?? 0) / Math.max(1, w * k), y: Math.abs(info.cropOffsetTop ?? 0) / Math.max(1, h * k) }, img: sharp(toneBuffer(data, info.channels, t), { raw: { width: info.width, height: info.height, channels: info.channels } }), enlarged: +k.toFixed(2) };
}
/** Makes the shade behind words on a photo as strong as this photo needs, and no stronger. */
async function readable(plan: EditPlan, slot: EditSlot, look: Look, base: Buffer): Promise<{ layer: Layer; contrast?: number }> {
  let layer = layout(plan, slot, look), contrast: number | undefined;
  for (const scrim of [0.8, 0.95, 1.1, 1.3]) {
    layer = layout(plan, slot, { ...look, scrim }); const on = layer.boxes.filter((b) => b.onPhoto && b.lines); if (!on.length) return { layer };
    const shaded = await sharp(base).composite([{ input: png(layer.back) }]).removeAlpha().raw().toBuffer({ resolveWithObject: true }); contrast = 21;
    for (const b of on) { const x = Math.max(0, Math.floor(b.x)), y = Math.max(0, Math.floor(b.y)), w = Math.min(plan.w - x, Math.ceil(b.w)), h = Math.min(plan.h - y, Math.ceil(b.h)); if (w < 4 || h < 4) continue;
      const cut = await sharp(shaded.data, { raw: { width: shaded.info.width, height: shaded.info.height, channels: shaded.info.channels } }).extract({ left: x, top: y, width: w, height: h }).raw().toBuffer(); contrast = Math.min(contrast, +(whiteContrast(cut, shaded.info.channels) * (b.ink ?? 1)).toFixed(2)); }
    if (contrast >= 4.5) break;
  }
  return { layer, contrast };
}
const grab = (a: ContentAsset, at: number) => (a.kind === "image" ? Promise.resolve(fs.readFileSync(mediaPath(a.file))) : frameAt(mediaPath(a.file), at, Math.min(1920, a.w ?? 1920)));

/** One picture: photo, layout, words. */
export async function renderImage(plan: EditPlan, slot: EditSlot, a: ContentAsset | undefined, look: Look): Promise<{ data: Buffer; contrast?: number; enlarged?: number }> {
  const src = a ? await grab(a, slot.start) : undefined, first = layout(plan, slot, look), canvas = sharp({ create: { width: plan.w, height: plan.h, channels: 3, background: first.ground } });
  if (!src) return { data: await canvas.composite([{ input: png(first.back) }, { input: png(first.front) }]).jpeg({ quality: 92, chromaSubsampling: "4:4:4" }).toBuffer() };
  const { img, enlarged } = await fitPhoto(src, first.photo, await toneFor(a, src, plan.params), { whole: plan.params.frame === "framed", ground: first.ground });
  const base = await canvas.composite([{ input: await img.png({ compressionLevel: 1 }).toBuffer(), left: first.photo.x, top: first.photo.y }]).png({ compressionLevel: 1 }).toBuffer(), { layer, contrast } = await readable(plan, slot, look, base);
  return { data: await sharp(base).composite([{ input: plan.look === "soft" ? await grained(layer.back) : png(layer.back) }, { input: png(layer.front) }]).jpeg({ quality: 92, mozjpeg: true, chromaSubsampling: "4:4:4" }).toBuffer(), contrast, enlarged };
}

/** Renders one plan into outDir. Returns the render with measurements, or an error (never throws). */
export async function renderPlan(plan: EditPlan, assets: ContentAsset[], outDir: string, opts: { logo?: string } = {}): Promise<Render> {
  ensureDirs(); fs.mkdirSync(outDir, { recursive: true });
  const name = `${plan.platform}-${plan.variant}`, byId = (id?: string) => assets.find((a) => a.id === id), tmp = fs.mkdtempSync(path.join(dirs.tmp, `${name}-`));
  try {
    const look: Look = { logo: await brandOf(opts.logo) };
    if (plan.kind === "image") {
      const s = plan.slots[0], out = path.join(outDir, `${name}.jpg`), r = await renderImage(plan, s, byId(s.assetId), look); fs.writeFileSync(out, r.data);
      return { platform: plan.platform, file: rel(out), thumb: rel(out), kind: "image", plan, measured: { bytes: r.data.length, w: plan.w, h: plan.h, contrast: r.contrast, enlarged: r.enlarged } };
    }
    const W = even(plan.w), H = even(plan.h), fps = 30, args: string[] = [], filters: string[] = [], useMusic = !!byId(plan.musicId), n = plan.slots.length, contrasts: number[] = [], big: number[] = [];
    // stills, colour tables and layouts first, all at once; ffmpeg then only cuts and stacks
    const shots = await Promise.all(plan.slots.map(async (s, i) => {
      const a = byId(s.assetId), l0 = layout(plan, s, look), area = { x: l0.photo.x, y: l0.photo.y, w: even(l0.photo.w), h: even(l0.photo.h) }, still = !a || a.kind === "image" || !!s.still, whole = plan.params.frame === "framed";
      const frame = a ? await grab(a, Math.min(s.start + 0.2, Math.max(0, (a.duration ?? 1) - 0.1))).catch(() => undefined) : undefined, t = await toneFor(a, frame, plan.params), back = path.join(tmp, `b${i}.png`), photo = path.join(tmp, `p${i}.jpg`), lut = path.join(tmp, `t${i}.cube`);
      let layer = l0, crop = { x: 0.5, y: 0.5 };
      if (frame) {
        const fit = await fitPhoto(frame, still ? { ...area, w: area.w * 2, h: area.h * 2 } : area, t, { whole, ground: l0.ground }); crop = fit.crop; if (s.role !== "end" || plan.look !== "soft") big.push(still ? fit.enlarged / 2 : fit.enlarged * ((a!.kind === "video" ? Math.min(1920, a!.w ?? 1920) : 1) / (a!.kind === "video" ? a!.w ?? 1920 : 1)));
        if (still) await fit.img.jpeg({ quality: 93, chromaSubsampling: "4:4:4" }).toFile(photo);
        if (l0.boxes.some((b) => b.onPhoto)) { const one = still ? await sharp(photo).resize(area.w, area.h).png().toBuffer() : await fit.img.png().toBuffer(), r = await readable(plan, s, look, await sharp({ create: { width: W, height: H, channels: 3, background: l0.ground } }).composite([{ input: one, left: area.x, top: area.y }]).png().toBuffer()); layer = r.layer; if (r.contrast) contrasts.push(r.contrast); }
      }
      const words: { file: string; x: number; y: number }[] = [];                       // the words one piece at a time, each cut to its own size
      for (const [n, one] of (layer.steps?.length ? layer.steps : s.text.length ? [layer.front] : []).entries()) { const { data, info } = await sharp(png(one)).trim({ background: "#00000000", threshold: 0 }).png().toBuffer({ resolveWithObject: true }), file = path.join(tmp, `f${i}-${n}.png`); fs.writeFileSync(file, data); words.push({ file, x: -(info.trimOffsetLeft ?? 0), y: -(info.trimOffsetTop ?? 0) }); }
      fs.writeFileSync(back, plan.look === "soft" ? await grained(layer.back) : png(layer.back)); if (a && !still && (t.glow || t.lift)) fs.writeFileSync(lut, cube(t));
      return { a: frame ? a : undefined, area, still, whole, back, words, photo, lut: fs.existsSync(lut) ? lut : undefined, crop, ground: l0.ground.replace("#", "0x") };
    }));
    // the timeline in frames: where each shot starts, and for how many frames it runs on under the start of the next one (soft look; the box look cuts hard)
    const soft = plan.look === "soft", over = soft ? STYLE.meltFrames : 0, at = [0]; for (const s of plan.slots) at.push(at[at.length - 1] + Math.max(1, Math.round(s.dur * fps)));
    let k = 0; const heard = shots.some((x) => x.a?.hasAudio && !x.still), aLabels: string[] = [], held = (png: string, frames: number) => { args.push("-i", png); return `[${k++}:v]format=rgba,loop=loop=-1:size=1:start=0,settb=1/${fps},setpts=N,trim=end_frame=${frames}`; };
    plan.slots.forEach((s, i) => {
      const x = shots[i], d = s.dur.toFixed(3), frames = at[i + 1] - at[i] + (i < n - 1 ? over : 0), long = (frames / fps + 0.1).toFixed(3), { area } = x, pad = area.w === W && area.h === H ? "" : `,pad=${W}:${H}:${area.x}:${area.y}:color=${x.ground}`, end = `fps=${fps},settb=1/${fps},setpts=N,setsar=1,format=yuv420p[c${i}]`;
      if (!x.a) { args.push("-f", "lavfi", "-t", long, "-i", `color=c=${x.ground}:s=${W}x${H}:r=${fps}`); filters.push(`[${k}:v]trim=end_frame=${frames},${end}`); }
      else if (x.still) {                                                                // a photo moves slowly: towards the viewer, in the soft look every other one away from the viewer
        const by = soft ? 0.07 : 0.03, z = soft && i % 2 ? `1+${by}*(1-on/${frames})` : `1+${by}*on/${frames}`;
        args.push("-i", x.photo); filters.push(`[${k}:v]zoompan=z='${z}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${area.w}x${area.h}:fps=${fps},trim=end_frame=${frames}${pad},${end}`);
      } else {
        args.push("-ss", s.start.toFixed(3), "-t", long, "-i", mediaPath(x.a.file));
        const fit = x.whole ? `scale=${area.w}:${area.h}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${area.w}:${area.h}:(ow-iw)/2:(oh-ih)/2:color=${x.ground}` : `scale=${area.w}:${area.h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${area.w}:${area.h}:'min(iw-ow,iw*${x.crop.x.toFixed(4)})':'min(ih-oh,ih*${x.crop.y.toFixed(4)})'`;
        filters.push(`[${k}:v]${fit}${x.lut ? `,format=gbrp,lut3d=file='${x.lut.replace(/\\/g, "/").replace(/:/g, "\\:")}'` : ""},fps=${fps},tpad=stop_mode=clone:stop_duration=2,trim=end_frame=${frames}${pad},${end}`);
        if (!useMusic && x.a.hasAudio) { filters.push(`[${k}:a]atrim=0:${d},asetpts=PTS-STARTPTS,aresample=48000,${SOUND},apad,atrim=0:${d}[a${i}]`); aLabels[i] = `[a${i}]`; }
      }
      k++; filters.push(`${held(x.back, frames)}[b${i}]`, `[c${i}][b${i}]overlay=0:0:shortest=1,format=yuv420p,settb=1/${fps},setpts=N,fps=${fps}[v${i}]`);
      if (!useMusic && heard && !aLabels[i]) { filters.push(`anullsrc=r=48000:cl=stereo,atrim=0:${d},${SOUND}[a${i}]`); aLabels[i] = `[a${i}]`; }
    });
    const total = (at[n] / fps).toFixed(3), music = byId(plan.musicId);
    // the pictures: hard cuts, or each one melting into the next while the brand stands still
    let last = "[v0]"; if (over && n > 1) for (let i = 1; i < n; i++) { filters.push(`${last}[v${i}]xfade=transition=fade:duration=${(over / fps).toFixed(4)}:offset=${(at[i] / fps).toFixed(4)}[x${i}]`); last = `[x${i}]`; }
    else { filters.push(`${plan.slots.map((_, i) => `[v${i}]`).join("")}concat=n=${n}:v=1:a=0[x]`); last = "[x]"; }
    // the words over them: the opening line stands from the first frame, later ones come in (soft look: piece by piece, rising a little) and leave with their shot
    plan.slots.forEach((s, i) => {
      const key = (x?: EditSlot) => (x ? `${x.text.join("|")}#${!!x.panel}#${!!x.melt}` : ""); if (!s.text.length || (i > 0 && key(plan.slots[i - 1]) === key(s) && s.role !== "hook")) return;
      let to = i + 1; while (to < n && key(plan.slots[to]) === key(s)) to++;             // the same words in the next shot stay where they are
      shots[i].words.forEach((w, j) => {
        const quiet = i === 0 && (j > 0 || !soft), from = at[i] + (quiet ? 0 : soft ? (i ? Math.round(over * 0.6) : 5) + j * 5 : 0), until = at[to] + (soft && to < n ? Math.round(over * 0.4) : 0), len = Math.max(2, until - from), inn = quiet || (!soft && !s.panel) ? 0 : soft ? 10 : 6, out = soft && to < n ? 6 : 0, T = (from / fps).toFixed(4);
        filters.push(`${held(w.file, len)}${inn ? `,fade=t=in:s=0:n=${inn}:alpha=1` : ""}${out ? `,fade=t=out:s=${len - out}:n=${out}:alpha=1` : ""},setpts=N+${from}[t${i}_${j}]`);
        filters.push(`${last}[t${i}_${j}]overlay=x=${w.x}:y='${w.y}${soft && inn ? `+${Math.round(H / 64)}*pow(max(0,1-(t-${T})/0.5),3)` : ""}':eof_action=pass:enable='between(t,${T},${((until - 0.5) / fps).toFixed(4)})'[o${i}_${j}]`); last = `[o${i}_${j}]`;
      });
    });
    filters.push(`${last}format=yuv420p[vout]`);
    if (music) { args.push("-i", mediaPath(music.file)); filters.push(`[${k}:a]atrim=0:${total},asetpts=PTS-STARTPTS,afade=t=in:d=0.3,afade=t=out:st=${Math.max(0, +total - 1.2).toFixed(2)}:d=1.2,loudnorm=I=${STYLE.lufs}:TP=-1.5:LRA=11,aresample=48000,${SOUND}[aout]`); k++; }
    else if (!heard) filters.push(`anullsrc=r=48000:cl=stereo,atrim=0:${total},${SOUND}[aout]`);       // nothing to hear: an empty track (some apps refuse a video without one), and no loudness to measure
    else filters.push(`${aLabels.join("")}concat=n=${n}:v=0:a=1,afade=t=out:st=${Math.max(0, +total - 0.8).toFixed(2)}:d=0.8,loudnorm=I=${STYLE.lufs}:TP=-1.5:LRA=11,aresample=48000,${SOUND}[aout]`);
    const out = path.join(outDir, `${name}.mp4`);
    await ffmpeg([...args, "-filter_complex", filters.join(";"), "-map", "[vout]", "-map", "[aout]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-aq-mode", "3", "-maxrate", W > H ? "12M" : "10M", "-bufsize", "20M", "-pix_fmt", "yuv420p", "-r", String(fps), "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", "-t", total, "-y", out]);
    const thumb = path.join(outDir, `${name}.jpg`); fs.writeFileSync(thumb, await frameAt(out, 0.5, 540));
    return { platform: plan.platform, file: rel(out), thumb: rel(thumb), kind: "video", plan, measured: { ...(await measureVideo(out, plan)), contrast: contrasts.length ? Math.min(...contrasts) : undefined, enlarged: big.length ? +Math.max(...big).toFixed(2) : undefined } };
  } catch (e) { return { platform: plan.platform, file: "", kind: plan.kind, plan, error: (e as Error).message.slice(0, 400) }; }
  finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
