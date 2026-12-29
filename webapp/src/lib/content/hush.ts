/** Videos are silent (the owner's wish): no voices of workers, no radio, no wind, and no music either. New ones are made that way (edit.ts, render.ts); only a
 *  track the owner ticks for one post is ever used. This takes the sound out of what was there before:
 *  first the finished videos that have not gone out (nothing is sent before that is done), then the clips in the library. The picture is copied as it is,
 *  never encoded again. A file polished by the owner in CapCut keeps the sound he gave it. */
import fs from "node:fs";
import type { Store } from "../types";
import { audit, load, transact } from "../store";
import { platformById, type PlatformId } from "../agents/content";
import { ffmpeg, mediaPath, probe } from "./media";
import type { ContentDay, Render } from "./types";

/** A check number for every picture as it lies in the file, in order. */
async function pictures(file: string): Promise<string[]> { const list = `${file}.crc`; try { await ffmpeg(["-i", file, "-map", "0:v:0", "-c", "copy", "-f", "framecrc", "-y", list]); return fs.readFileSync(list, "utf8").split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split(",").slice(4, 6).join().replace(/\s/g, "")); } finally { fs.rmSync(list, { force: true }); } }
/** Takes the sound out of a video file. track: an empty sound track stays in it (some apps refuse a video without one). The new file takes the old one's
 *  place only when every picture is in it, unchanged; otherwise the old one stays and this throws. */
export async function dropSound(file: string, o: { track?: boolean } = {}): Promise<{ bytes: number; duration?: number }> {
  const ext = (file.split(".").pop() ?? "").toLowerCase(), form = ext === "webm" ? "webm" : ext === "mov" ? "mov" : "mp4", tmp = `${file}.quiet`, was = await probe(file); if (!was.hasVideo) throw new Error("no picture in this file");
  try {
    await ffmpeg(["-i", file, ...(o.track ? ["-f", "lavfi", "-t", String(was.duration ?? 60), "-i", "anullsrc=r=48000:cl=stereo"] : []), "-map", "0:v:0", ...(o.track ? ["-map", "1:a", "-c:a", form === "webm" ? "libopus" : "aac", "-b:a", "64k"] : ["-an"]), "-c:v", "copy", "-map_metadata", "0", ...(form === "webm" ? [] : ["-movflags", "+faststart"]), "-f", form, "-y", tmp], { timeoutMs: 3 * 60000 });
    const now = await probe(tmp), [a, b] = await Promise.all([pictures(file), pictures(tmp)]); if (!now.hasVideo || now.hasAudio !== !!o.track || now.w !== was.w || now.h !== was.h || !a.length || a.join() !== b.join()) throw new Error(`the copy is not complete (${b.length} of ${a.length} pictures)`);
    fs.renameSync(tmp, file); return { bytes: fs.statSync(file).size, duration: now.duration };
  } finally { fs.rmSync(tmp, { force: true }); }
}

/** A finished video from before, which may still have sound in it: the clips' own, or music from the library. */
export const ownSound = (r: Render | undefined): boolean => !!r && r.kind === "video" && !!r.file && !r.error && !r.polished && r.sound === undefined;
const chosen = (d: ContentDay) => d.versions.find((v) => v.id === d.chosen)?.renders ?? [], isOut = (d: ContentDay, p: PlatformId) => !!d.handed?.[p] || (!!d.published?.[p] && !d.published[p]!.error);
/** Finished videos that have not gone out and still have it, newest day first. */
const waiting = (s: Store) => [...new Set((s.contentDays ?? []).filter((d) => ["awaiting-owner", "approved"].includes(d.status) || (d.status === "done" && Date.now() - Date.parse(d.date) < 4 * 86400000)).flatMap((d) => chosen(d).filter((r) => ownSound(r) && !isOut(d, r.platform)).map((r) => r.file)))];
/** Posts of the last 30 days that went out with it: only the owner can decide whether they stay. */
export const outLoud = (s: Pick<Store, "contentDays">, now = Date.now()) => (s.contentDays ?? []).filter((d) => now - Date.parse(d.date) < 30 * 86400000).flatMap((d) => chosen(d).filter((r) => ownSound(r) && isOut(d, r.platform) && (r.measured?.loudness ?? -99) > -60).map((r) => ({ id: `${d.id}:${r.platform}`, date: d.date, title: d.title, name: platformById(r.platform).name, url: d.published?.[r.platform]?.url, music: !!r.plan.musicId })));

const g = globalThis as unknown as { __hushing?: boolean; __hushFailed?: Set<string> };
/** One pass. repack writes the ready-to-post copy of a file again. Returns how many files were changed. */
export async function hushTick(repack: (s: Store, d: ContentDay, p: PlatformId) => unknown): Promise<number> {
  if (g.__hushing) return 0; g.__hushing = true; const failed = (g.__hushFailed ??= new Set()); let n = 0, saved = 0, clips = 0;
  try {
    for (const file of waiting(load())) {
      const r = await dropSound(mediaPath(file), { track: true }).then((x) => ({ ...x, error: "" }), (e) => ({ bytes: 0, error: (e as Error).message.slice(0, 160) })); if (!r.error) n++;
      transact((s) => { for (const d of s.contentDays ?? []) for (const x of chosen(d)) { if (x.file !== file || !ownSound(x) || isOut(d, x.platform)) continue; x.sound = r.error ? "kept" : "none"; if (!r.error && x.measured) { x.measured.bytes = r.bytes; delete x.measured.loudness; }
        d.log.push({ t: new Date().toISOString(), who: "Editor", text: `${platformById(x.platform).name}: ${r.error ? `the sound could not be taken out (${r.error})` : "the sound is taken out"}` }); if (!r.error && d.packaged[x.platform]) repack(s, d, x.platform); } });
    }
    for (const a of (load().contentAssets ?? []).filter((x) => x.kind === "video" && x.hasAudio && !x.gone && !failed.has(x.id))) {
      try { const f = mediaPath(a.file), before = fs.statSync(f).size, r = await dropSound(f); saved += before - r.bytes; clips++; n++; transact((s) => { const x = s.contentAssets?.find((y) => y.id === a.id); if (x) { x.hasAudio = false; x.bytes = r.bytes; if (r.duration) x.duration = +r.duration.toFixed(2); } }); }
      catch (e) { failed.add(a.id); transact((s) => audit(s, "Asset manager", "asset.sound_kept", `${a.id}: ${(e as Error).message.slice(0, 160)}; videos do not use it`)); }     // tried again after the next start
    }
    if (clips) transact((s) => audit(s, "Asset manager", "asset.sound_removed", `${clips} clip(s): own sound taken out, ${(saved / 1048576).toFixed(1)} MB freed`)); return n;
  } finally { g.__hushing = false; }
}
