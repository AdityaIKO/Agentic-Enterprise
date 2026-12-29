/** Media files for the content studio: where they live, and the facts the asset manager needs (size, length, sharpness, brightness, look-alike hash).
 *  Server only. Uses the bundled ffmpeg (ffmpeg-static) or FFMPEG_PATH, and sharp for pictures. Files sit next to the data file, never in git. */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import sharp from "sharp";
import { dhash } from "./assets";

const req = createRequire(import.meta.url);
// always full paths: .env.example gives short ones (./data/store.json), and mediaPath compares with a full one
export const DATA_DIR = path.dirname(path.resolve(process.env.DATA_FILE || path.join("data", "store.json")));
export const MEDIA_DIR = path.resolve(process.env.MEDIA_DIR || path.join(DATA_DIR, "media"));
export const dirs = { assets: path.join(MEDIA_DIR, "assets"), thumbs: path.join(MEDIA_DIR, "thumbs"), renders: path.join(MEDIA_DIR, "renders"), packages: path.join(MEDIA_DIR, "packages"), tmp: path.join(MEDIA_DIR, "tmp") };
export function ensureDirs() { for (const d of Object.values(dirs)) fs.mkdirSync(d, { recursive: true }); }
/** Absolute path of a media file named relative to MEDIA_DIR; refuses anything that would leave it. */
export function mediaPath(rel: string): string {
  const p = path.resolve(MEDIA_DIR, rel); if (p !== MEDIA_DIR && !p.startsWith(MEDIA_DIR + path.sep)) throw new Error("bad media path"); return p;
}
export const rel = (abs: string) => path.relative(MEDIA_DIR, abs).split(path.sep).join("/");

export function ffmpegPath(): string {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  try { const p = req("ffmpeg-static") as string | null; if (p && fs.existsSync(p)) return p; } catch { /* not installed */ }
  return "ffmpeg";
}
/** The reason in ffmpeg's log. It says the cause first and then several lines that are the same for every failure; those help nobody. */
export function whyFailed(log: string): string {
  const lines = log.split(/[\r\n]+/).map((l) => l.replace(/^(?:\[[^\]]*@ 0x[0-9a-f]+\]\s*)+/, "").trim()).filter(Boolean), empty = /^(?:Stream #|Input #|Output #|Stream mapping|Duration:|Side data|Metadata|Conversion failed|Error (?:re)?initializing (?:a simple filtergraph|complex filters|filters)|Failed to inject frame|Error while (?:processing the decoded|filtering)|Error (?:opening output files|sending frames|applying filter)|Task finished with error|Terminating (?:demuxer|thread)|Nothing was written|frame=|size=|video:|Press \[q\])/i;
  const said = lines.filter((l) => !empty.test(l)), cause = said.filter((l) => /error|invalid|cannot|can't|unable|no such|not found|unknown|failed|does not|do not match|moov atom|denied|no space|needs to be|NaN|too (?:many|small|large|short)/i.test(l)); return ((cause.length ? cause : said.length ? said : lines).slice(-2).join(" | ") || "no reason given").slice(0, 300);
}
/** Runs ffmpeg; resolves with stderr (ffmpeg reports there), rejects with its last lines on failure. */
export function ffmpeg(args: string[], o: { timeoutMs?: number } = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpegPath(), ["-hide_banner", "-nostdin", ...args], { stdio: ["ignore", "ignore", "pipe"] }); let err = "";
    const timer = setTimeout(() => { p.kill("SIGKILL"); reject(new Error("ffmpeg took too long")); }, o.timeoutMs ?? 10 * 60000);
    p.stderr.on("data", (d) => { err += d; if (err.length > 2e6) err = err.slice(-1e6); });
    p.on("error", (e) => { clearTimeout(timer); reject(e); });
    p.on("close", (code) => { clearTimeout(timer); if (code === 0) resolve(err); else reject(Object.assign(new Error(`ffmpeg failed: ${whyFailed(err)}`), { stderr: err })); });
  });
}

export interface Probe { duration?: number; w?: number; h?: number; rotation?: number; hasVideo: boolean; hasAudio: boolean }
/** Facts from "ffmpeg -i" (no separate ffprobe needed). Width and height are as shown, after the phone's rotation flag. */
export async function probe(file: string): Promise<Probe> {
  const out = await ffmpeg(["-i", file]).catch((e: Error & { stderr?: string }) => e.stderr ?? e.message);                   // "-i" alone exits 1 by design; the facts are in the text either way
  const dur = out.match(/Duration:\s*(\d+):(\d+):([\d.]+)/), vid = out.match(/Stream #[^\n]*Video:[^\n]*?\s(\d{2,5})x(\d{2,5})[\s,\[]/), rot = out.match(/rotation of (-?[\d.]+) degrees/) ?? out.match(/rotate\s*:\s*(-?\d+)/);
  const rotation = rot ? Math.round(+rot[1]) : 0; let w = vid ? +vid[1] : undefined, h = vid ? +vid[2] : undefined;
  if (w && h && Math.abs(rotation) % 180 === 90) [w, h] = [h, w];
  const duration = dur ? +dur[1] * 3600 + +dur[2] * 60 + +dur[3] : undefined;
  return { duration: duration && duration > 0 ? duration : undefined, w, h, rotation, hasVideo: !!vid, hasAudio: /Stream #[^\n]*Audio:/.test(out) };
}

/** Sharpness (spread of edge strength), mean brightness and look-alike hash of a picture. */
export async function pictureFacts(input: string | Buffer): Promise<{ sharpness: number; brightness: number; dhash: string; w: number; h: number }> {
  const img = sharp(input, { failOn: "none" }).rotate(); const meta = await img.metadata();
  const oriented = (meta.orientation ?? 1) >= 5; const w = (oriented ? meta.height : meta.width) ?? 0, h = (oriented ? meta.width : meta.height) ?? 0;
  // computed on the pixels themselves (sharp's stats() describes the input, not the processed picture)
  const { data, info } = await img.clone().greyscale().resize({ width: 640, height: 640, fit: "inside" }).raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height; let sum = 0, n = 0, es = 0, es2 = 0;
  let sq = 0; for (let i = 0; i < data.length; i++) { sum += data[i]; sq += data[i] * data[i]; }
  const greyStd = Math.sqrt(Math.max(1, sq / data.length - (sum / data.length) ** 2));
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x, l = data[i - 1] + data[i + 1] + data[i - W] + data[i + W] - 4 * data[i]; es += l; es2 += l * l; n++; }
  const mean = es / n, sharpness = (100 * Math.sqrt(Math.max(0, es2 / n - mean * mean))) / greyStd;    // edge strength relative to contrast: a dark but sharp photo is still sharp
  const stats = { channels: [{ mean: sum / data.length }] }, edges = { channels: [{ stdev: sharpness }] };
  const tiny = await sharp(input, { failOn: "none" }).rotate().greyscale().resize(9, 8, { fit: "fill" }).raw().toBuffer();
  return { sharpness: +edges.channels[0].stdev.toFixed(2), brightness: +stats.channels[0].mean.toFixed(1), dhash: dhash(tiny), w, h };
}

export const sha256 = (buf: Buffer) => crypto.createHash("sha256").update(buf).digest("hex");

/** One frame of a video as a JPEG buffer. */
export async function frameAt(file: string, sec: number, width = 640): Promise<Buffer> {
  ensureDirs(); const out = path.join(dirs.tmp, `f-${crypto.randomBytes(4).toString("hex")}.jpg`);
  try { await ffmpeg(["-ss", sec.toFixed(2), "-i", file, "-frames:v", "1", "-vf", `scale=${width}:-2`, "-q:v", "3", "-y", out]); return fs.readFileSync(out); } finally { fs.rmSync(out, { force: true }); }
}

/** Facts for an uploaded file, and a thumbnail written to thumbs/. */
export async function analyse(abs: string, kind: "image" | "video" | "music", id: string) {
  ensureDirs(); const thumb = path.join(dirs.thumbs, `${id}.jpg`);
  if (kind === "image") {
    const f = await pictureFacts(abs); await sharp(abs, { failOn: "none" }).rotate().resize({ width: 480, height: 480, fit: "inside" }).jpeg({ quality: 78 }).toFile(thumb);
    return { ...f, thumb: rel(thumb) };
  }
  const p = await probe(abs);
  if (kind === "music") { if (!p.hasAudio) throw new Error("No audio found in this file"); return { duration: p.duration, hasAudio: true }; }
  if (!p.hasVideo || !p.duration) throw new Error("No video found in this file");
  const at = [0.15, 0.5, 0.85].map((x) => Math.min(p.duration! - 0.05, p.duration! * x));
  const facts = await Promise.all(at.map(async (t) => pictureFacts(await frameAt(abs, t))));
  fs.writeFileSync(thumb, await sharp(await frameAt(abs, at[1], 480)).jpeg({ quality: 78 }).toBuffer());
  return { w: p.w, h: p.h, duration: +p.duration.toFixed(2), hasAudio: p.hasAudio, sharpness: Math.min(...facts.map((f) => f.sharpness)), brightness: +(facts.reduce((s, f) => s + f.brightness, 0) / 3).toFixed(1), dhash: facts[1].dhash, thumb: rel(thumb) };
}
