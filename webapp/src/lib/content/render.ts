/** Renders an edit plan to a file and measures it. Server only. Text is drawn as transparent overlays (resvg, system fonts), video is cut and encoded
 *  with ffmpeg, pictures are cropped with sharp (content-aware crop, no generation). */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { Resvg } from "@resvg/resvg-js";
import { ffmpeg, frameAt, probe, mediaPath, dirs, ensureDirs, rel } from "./media";
import { overlaySvg, endCardSvg, cardSvg, logoSpot, INK } from "./overlay";
import { framed } from "./review";
import { STYLE } from "./edit";
import type { ContentAsset, EditPlan, EditSlot, Measured, Render } from "./types";

const png = (svg: string) => Buffer.from(new Resvg(svg, { font: { loadSystemFonts: true, defaultFontFamily: "Arial" }, fitTo: { mode: "original" } }).render().asPng());

const even = (n: number) => Math.round(n / 2) * 2;
/** Measures a finished video: length, loudness (LUFS), seconds of black, size. */
export async function measureVideo(file: string, plan: EditPlan): Promise<Measured> {
  const pr = await probe(file), bytes = fs.statSync(file).size;
  const loud = await ffmpeg(["-i", file, "-af", "ebur128", "-vn", "-f", "null", "-"]).catch(() => ""), lufs = [...loud.matchAll(/I:\s*(-?[\d.]+) LUFS/g)].pop();
  const black = await ffmpeg(["-i", file, "-vf", "blackdetect=d=0.1:pix_th=0.08", "-an", "-f", "null", "-"]).catch(() => "");
  const blackSec = [...black.matchAll(/black_duration:([\d.]+)/g)].reduce((s, m) => s + +m[1], 0);
  return { duration: pr.duration, loudness: lufs ? +lufs[1] : undefined, blackSec: +blackSec.toFixed(2), bytes, w: pr.w ?? plan.w, h: pr.h ?? plan.h, hasAudio: pr.hasAudio };
}

/** Renders one plan into outDir. Returns the render with measurements, or an error (never throws). */
/** The brand mark file: the one set in the studio settings, else the bundled logomark, else none. */
export function logoFile(setting?: string): string | undefined {
  const own = setting ? mediaPath(setting) : undefined, bundled = path.join(process.cwd(), "public", "brand", "logomark.png");
  return own && fs.existsSync(own) ? own : fs.existsSync(bundled) ? bundled : undefined;
}

export async function renderPlan(plan: EditPlan, assets: ContentAsset[], outDir: string, opts: { logo?: string } = {}): Promise<Render> {
  ensureDirs(); fs.mkdirSync(outDir, { recursive: true });
  const name = `${plan.platform}-${plan.variant}`, byId = (id?: string) => assets.find((a) => a.id === id);
  const tmp = fs.mkdtempSync(path.join(dirs.tmp, `${name}-`));
  try {
    if (plan.kind === "image") {
      const s = plan.slots[0], a = byId(s.assetId), out = path.join(outDir, `${name}.jpg`);
      let base: ReturnType<typeof sharp>;
      if (!a) base = sharp({ create: { width: plan.w, height: plan.h, channels: 3, background: INK } });
      else { const src = a.kind === "image" ? mediaPath(a.file) : await frameAt(mediaPath(a.file), s.start, 1920); base = sharp(src, { failOn: "none" }).rotate().resize(plan.w, plan.h, { fit: "cover", position: sharp.strategy.attention }); }
      const lift = 1 + (plan.params.brightness || 0);
      const ov = overlaySvg(plan, { ...s, role: "hook", text: [s.text[0]] }), ov2 = overlaySvg(plan, { ...s, role: "body", text: s.text.slice(1) });
      const layers: { input: Buffer; left?: number; top?: number }[] = [{ input: png(ov.svg) }, { input: png(ov2.svg) }];
      if (opts.logo) { const L = logoSpot(plan); layers.push({ input: await sharp(opts.logo).resize(L.size, L.size, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).ensureAlpha().png().toBuffer(), left: L.x, top: L.y }); }
      await base.modulate({ brightness: lift, saturation: 1.05 }).composite(layers).jpeg({ quality: 92, mozjpeg: true }).toFile(out);
      return { platform: plan.platform, file: rel(out), thumb: rel(out), kind: "image", plan, measured: { bytes: fs.statSync(out).size, w: plan.w, h: plan.h } };
    }
    const W = even(plan.w), H = even(plan.h), fps = 30, args: string[] = [], filters: string[] = [], labels: string[] = [], aLabels: string[] = [];
    let k = 0; const bright = (plan.params.brightness || 0).toFixed(3), useMusic = !!byId(plan.musicId);
    plan.slots.forEach((s, i) => {
      const a = byId(s.assetId), ovFile = path.join(tmp, `ov${i}.png`);
      fs.writeFileSync(ovFile, png(s.role === "end" ? endCardSvg(plan, s).svg : s.role === "card" ? cardSvg(plan, s).svg : overlaySvg(plan, s).svg));
      const d = s.dur.toFixed(3), frames = Math.max(1, Math.round(s.dur * fps));
      if (s.role === "end" || s.role === "card" || !a) { args.push("-loop", "1", "-framerate", String(fps), "-t", d, "-i", ovFile); filters.push(`[${k}:v]scale=${W}:${H},setsar=1,format=yuv420p${s.role === "end" ? ",fade=t=in:st=0:d=0.3" : s.role === "card" ? ",fade=t=in:st=0:d=0.15" : ""}[v${i}]`); k++; }
      else {
        const grade = `eq=contrast=1.05:saturation=1.06:brightness=${bright}`;
        // footage of another shape is shown whole (or a square of it) on a blurred, darkened copy of itself, instead of a thin crop blown up
        const frameIt = framed(plan, a), fa = Math.max(W / H, Math.min(1, (a.w ?? W) / (a.h ?? H))), fgH = even(Math.min(H, W / fa)), fy = Math.round((H - fgH) / 2);
        const box = `split[x${i}][y${i}];[x${i}]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},boxblur=30:3,eq=brightness=-0.3[bg${i}];[y${i}]crop='min(iw,ih*${fa.toFixed(4)})':'min(ih,iw/${fa.toFixed(4)})',scale=${W}:${fgH}:flags=lanczos,unsharp=5:5:0.8[fg${i}];[bg${i}][fg${i}]overlay=0:${fy}`;
        if (frameIt && (s.still || a.kind === "image")) {
          if (a.kind === "image") args.push("-i", mediaPath(a.file)); else args.push("-ss", s.start.toFixed(3), "-i", mediaPath(a.file), "-frames:v", "1");
          filters.push(`[${k}:v]${box},zoompan=z='min(zoom+${(0.04 / frames).toFixed(5)},1.04)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${W}x${H}:fps=${fps},trim=end_frame=${frames},setsar=1,format=yuv420p,${grade}[b${i}]`);
        } else if (frameIt) {
          args.push("-ss", s.start.toFixed(3), "-t", d, "-i", mediaPath(a.file));
          filters.push(`[${k}:v]${box},setsar=1,fps=${fps},trim=duration=${d},setpts=PTS-STARTPTS,format=yuv420p,${grade}[b${i}]`);
          if (!useMusic && a.hasAudio) { filters.push(`[${k}:a]atrim=0:${d},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo[a${i}]`); aLabels[i] = `[a${i}]`; }
        } else if (s.still || a.kind === "image") {
          if (a.kind === "image") args.push("-i", mediaPath(a.file)); else args.push("-ss", s.start.toFixed(3), "-i", mediaPath(a.file), "-frames:v", "1");
          filters.push(`[${k}:v]scale=${Math.round(W * 1.06)}:${Math.round(H * 1.06)}:force_original_aspect_ratio=increase:flags=lanczos,crop=${Math.round(W * 1.06)}:${Math.round(H * 1.06)},zoompan=z='min(zoom+${(0.05 / frames).toFixed(5)},1.05)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${W}x${H}:fps=${fps},trim=end_frame=${frames},setsar=1,format=yuv420p,eq=contrast=1.03:saturation=1.05:brightness=${bright}[b${i}]`);
        } else {
          args.push("-ss", s.start.toFixed(3), "-t", d, "-i", mediaPath(a.file));
          filters.push(`[${k}:v]scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H},setsar=1,fps=${fps},trim=duration=${d},setpts=PTS-STARTPTS,format=yuv420p,eq=contrast=1.04:saturation=1.06:brightness=${bright}[b${i}]`);
          if (!useMusic && a.hasAudio) { filters.push(`[${k}:a]atrim=0:${d},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo[a${i}]`); aLabels[i] = `[a${i}]`; }
        }
        k++;
        args.push("-loop", "1", "-framerate", String(fps), "-t", d, "-i", ovFile);
        filters.push(`[${k}:v]format=rgba,fade=t=in:st=0.12:d=0.25:alpha=1[o${i}]`, `[b${i}][o${i}]overlay=0:0:shortest=1,trim=duration=${d},setpts=PTS-STARTPTS${i === 0 ? ",fade=t=in:st=0:d=0.25" : ""}[v${i}]`);
        k++;
      }
      labels.push(`[v${i}]`);
      if (!useMusic && !aLabels[i]) { filters.push(`anullsrc=r=48000:cl=stereo,atrim=0:${d}[a${i}]`); aLabels[i] = `[a${i}]`; }
    });
    const total = plan.slots.reduce((s, x) => s + x.dur, 0).toFixed(3);
    if (opts.logo) {
      const L = logoSpot(plan); let t = 0; const off: string[] = [];
      for (const s of plan.slots) { if (s.role === "card" || s.role === "end") off.push(`between(t,${t.toFixed(3)},${(t + s.dur).toFixed(3)})`); t += s.dur; }
      args.push("-loop", "1", "-i", opts.logo);
      filters.push(`${labels.join("")}concat=n=${labels.length}:v=1:a=0[vcat]`, `[${k}:v]format=rgba,scale=${L.size}:${L.size}:force_original_aspect_ratio=decrease,pad=${L.size}:${L.size}:(ow-iw)/2:(oh-ih)/2:color=black@0,colorchannelmixer=aa=0.85[logo]`,
        `[vcat][logo]overlay=${L.x}:${L.y}:shortest=1${off.length ? `:enable='not(${off.join("+")})'` : ""}[vout]`);
      k++;
    } else filters.push(`${labels.join("")}concat=n=${labels.length}:v=1:a=0[vout]`);
    const music = byId(plan.musicId);
    if (music) { args.push("-i", mediaPath(music.file)); filters.push(`[${k}:a]atrim=0:${total},asetpts=PTS-STARTPTS,afade=t=in:d=0.3,afade=t=out:st=${Math.max(0, +total - 1.2).toFixed(2)}:d=1.2,loudnorm=I=${STYLE.lufs}:TP=-1.5:LRA=11,aresample=48000[aout]`); k++; }
    else filters.push(`${aLabels.join("")}concat=n=${aLabels.length}:v=0:a=1,afade=t=out:st=${Math.max(0, +total - 0.8).toFixed(2)}:d=0.8,loudnorm=I=${STYLE.lufs}:TP=-1.5:LRA=11,aresample=48000[aout]`);
    const out = path.join(outDir, `${name}.mp4`);
    await ffmpeg([...args, "-filter_complex", filters.join(";"), "-map", "[vout]", "-map", "[aout]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-maxrate", W > H ? "12M" : "10M", "-bufsize", "20M", "-pix_fmt", "yuv420p", "-r", String(fps), "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", "-t", total, "-y", out]);
    const thumb = path.join(outDir, `${name}.jpg`); fs.writeFileSync(thumb, await frameAt(out, Math.min(1.0, +total / 3), 540));
    return { platform: plan.platform, file: rel(out), thumb: rel(thumb), kind: "video", plan, measured: await measureVideo(out, plan) };
  } catch (e) { return { platform: plan.platform, file: "", kind: plan.kind, plan, error: (e as Error).message.slice(0, 400) }; }
  finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
