/** Asset manager rules, pure: what makes a photo, clip or music track usable, how near-duplicates are found, and which assets fit a shot.
 *  Tags (product line, shot type) come from the owner at upload. What is really in a picture is written down by the picture expert (sight.ts). */
import type { ContentAsset, ShotType } from "./types";
import type { LineId } from "./lines";

export const LIMITS = {
  minShortSide: 480, goodShortSide: 1080,          // px; below 480 the asset is not used, below 1080 it is a warning (low-resolution footage is shown framed, not blown up)
  minClipSec: 1.0, goodClipSec: 2.0,                // a clip shorter than 1 s cannot hold a shot
  blurry: 8, soft: 14,                              // sharpness: edge strength relative to contrast, measured at 640 px. Calibrated on photos blurred on purpose: sharp 24-93, slight blur 10-19, clear blur 3-7
  dark: 45, bright: 215,                            // mean brightness 0-255
  nearDuplicate: 6,                                 // difference-hash distance (of 64 bits) at or below this: looks the same
  maxBytes: 300 * 1024 * 1024,
};
export const IMAGE_EXT = ["jpg", "jpeg", "png", "webp"];
export const VIDEO_EXT = ["mp4", "mov", "m4v", "webm"];
export const MUSIC_EXT = ["mp3", "m4a", "aac", "wav"];
export function kindOf(name: string): ContentAsset["kind"] | null {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  return IMAGE_EXT.includes(ext) ? "image" : VIDEO_EXT.includes(ext) ? "video" : MUSIC_EXT.includes(ext) ? "music" : null;
}
/** Why a file type is refused, in plain words. */
export function refusedType(name: string): string {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (ext === "heic" || ext === "heif") return "HEIC photos (iPhone default) cannot be read here. On the iPhone choose Settings, Camera, Formats, Most Compatible, or share the photo as JPEG.";
  return `".${ext}" is not supported. Use JPG, PNG or WebP for photos, MP4, MOV or WebM for video, MP3, M4A or WAV for music.`;
}

export interface Facts { kind: ContentAsset["kind"]; w?: number; h?: number; duration?: number; sharpness?: number; brightness?: number; hasAudio?: boolean; rights: boolean }
/** Quality flags and an overall level. "bad" assets are kept in the library but the editor will not use them. */
export function quality(f: Facts): ContentAsset["quality"] {
  const flags: string[] = []; let bad = false;
  if (!f.rights) { flags.push("Rights not confirmed: tick that you own it or may use it"); bad = true; }
  if (f.kind !== "music" && f.w && f.h) {
    const short = Math.min(f.w, f.h);
    if (short < LIMITS.minShortSide) { flags.push(`Too small: ${f.w}x${f.h}, needs at least ${LIMITS.minShortSide} px on the short side`); bad = true; }
    else if (short < LIMITS.goodShortSide) flags.push(`Low resolution: ${f.w}x${f.h}; 1080 px or more on the short side looks sharper`);
  }
  if (f.kind === "video" && f.duration !== undefined) {
    if (f.duration < LIMITS.minClipSec) { flags.push(`Too short: ${f.duration.toFixed(1)} s`); bad = true; }
    else if (f.duration < LIMITS.goodClipSec) flags.push(`Short clip: ${f.duration.toFixed(1)} s; 3 s or more gives the editor room`);
  }
  if (f.kind === "music" && f.duration !== undefined && f.duration < 10) flags.push(`Music track is only ${f.duration.toFixed(0)} s`);
  if (f.sharpness !== undefined) { if (f.sharpness < LIMITS.blurry) { flags.push("Blurry"); bad = true; } else if (f.sharpness < LIMITS.soft) flags.push("A little soft"); }
  if (f.brightness !== undefined) { if (f.brightness < LIMITS.dark) flags.push("Very dark"); else if (f.brightness > LIMITS.bright) flags.push("Very bright, details may be lost"); }
  return { sharpness: f.sharpness, brightness: f.brightness, flags, level: bad ? "bad" : flags.length ? "warn" : "good" };
}

/** Number of differing bits between two 64-bit hashes in hex. */
export function hamming(a: string, b: string): number { let n = 0; for (let i = 0; i < Math.min(a.length, b.length); i++) { let x = parseInt(a[i], 16) ^ parseInt(b[i], 16); while (x) { n += x & 1; x >>= 1; } } return n; }
/** Difference hash from a 9x8 greyscale thumbnail (72 values, row by row). */
export function dhash(grey: ArrayLike<number>): string {
  let bits = ""; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += grey[y * 9 + x] < grey[y * 9 + x + 1] ? "1" : "0";
  let hex = ""; for (let i = 0; i < 64; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16); return hex;
}
/** Same file already in the library, or one that looks the same. */
export function duplicateOf(a: { sha256: string; dhash?: string; kind: string }, library: ContentAsset[]): { asset: ContentAsset; exact: boolean } | null {
  const live = library.filter((x) => !x.archived);
  const exact = live.find((x) => x.sha256 === a.sha256); if (exact) return { asset: exact, exact: true };
  if (!a.dhash || a.kind === "music") return null;
  const near = live.find((x) => x.kind === a.kind && x.dhash && hamming(x.dhash, a.dhash!) <= LIMITS.nearDuplicate); return near ? { asset: near, exact: false } : null;
}

/** Assets the editor may use for a line and shot: rights confirmed, not "bad", not archived. Best first: good before warn, least recently used, sharper. */
export function usable(library: ContentAsset[], o: { line: LineId; shots?: ShotType[]; kind?: ContentAsset["kind"]; today?: string }): ContentAsset[] {
  const lastUse = (a: ContentAsset) => a.used.reduce((m, u) => (u.date > m ? u.date : m), "");
  return library.filter((a) => !a.archived && a.quality.level !== "bad" && a.rights && !stamped(a) && (a.line === o.line || a.line === "all") && (!o.kind || a.kind === o.kind) && (!o.shots || o.shots.includes(a.shot)))
    .sort((a, b) => (o.today ? Number(justUsed(a, o.today)) - Number(justUsed(b, o.today)) : 0) || (a.quality.level === b.quality.level ? 0 : a.quality.level === "good" ? -1 : 1) || lastUse(a).localeCompare(lastUse(b)) || (b.quality.sharpness ?? 0) - (a.quality.sharpness ?? 0) || a.id.localeCompare(b.id));
}
/** Another name or an old stamp lies on it: never chosen by the team. The owner can still pick it by hand, and "Look again" in the library asks once more. */
export const stamped = (a: ContentAsset) => !!a.vision?.watermark || !!(a.vision?.foreignLogo && a.vision.rule);
/** Posted anywhere within the last days: the audience has just seen it. */
export const justUsed = (a: ContentAsset, today: string, days = 3) => a.used.some((u) => { const d = (Date.parse(today) - Date.parse(u.date)) / 86400000; return d >= 0 && d <= days; });
/** How much there is to show: usable photos and clips, and how many of them were not posted in the last two weeks. */
export const stock = (lib: ContentAsset[], today: string) => { const all = lib.filter((a) => a.kind !== "music" && !a.archived && a.rights && a.quality.level !== "bad" && !stamped(a)); return { all: all.length, fresh: all.filter((a) => !justUsed(a, today, 14)).length }; };
/** Days since an asset was last used on a platform (Infinity when never). */
export function daysSinceUse(a: ContentAsset, platform: string, today: string): number {
  const d = a.used.filter((u) => u.platform === platform).map((u) => u.date).sort().pop(); return d ? Math.round((Date.parse(today) - Date.parse(d)) / 86400000) : Infinity;
}
