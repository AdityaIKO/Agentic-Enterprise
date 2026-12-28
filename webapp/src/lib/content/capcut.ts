/** CapCut hand-off, server only. The pack gives the owner (or a computer-use assistant on the owner's Mac) the day's cut as parts that are
 *  easy to finish in CapCut Desktop: clean shots in order, the music, the on-screen text as an .srt caption file, the end card and logo,
 *  the agents' own cut for reference, the post captions and a README. The polished file comes back through Telegram or the Content page,
 *  is measured and checked, and replaces the agents' cut for that platform before the owner's OK. Nothing here edits inside CapCut. */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import type { Store } from "../types";
import { audit, load, transact } from "../store";
import { platformById, type PlatformId } from "../agents/content";
import { ffmpeg, probe, frameAt, mediaPath, dirs, ensureDirs, rel } from "./media";
import { cube, type Tone } from "./grade";
import { layout } from "./overlay";
import { measureVideo, logoFile, brandOf, png, renderImage, toneOf } from "./render";
import { contentSettings } from "./plan";
import { captionsFor } from "./day";
import { numbers } from "./pick";
import { zip } from "./zip";
import type { ContentAsset, ContentDay, EditPlan, EditSlot, Measured, Render } from "./types";

const even = (n: number) => Math.round(n / 2) * 2;

/** The video render the pack is for: the asked platform, else the first video platform of the day. */
export function videoRender(d: ContentDay, platform?: PlatformId): Render | undefined {
  const v = d.versions.find((x) => x.id === d.chosen); if (!v) return undefined;
  const vids = v.renders.filter((r) => r.kind === "video" && r.file && !r.error);
  return platform ? vids.find((r) => r.platform === platform) : d.platforms.map((p) => vids.find((r) => r.platform === p.platform)).find(Boolean);
}

/** Reads a platform out of words like "final tiktok", "/capcut story", "final yt-short". */
export function platformIn(d: ContentDay, text: string): PlatformId | undefined {
  const t = text.toLowerCase(), v = d.versions.find((x) => x.id === d.chosen), vids = (v?.renders ?? []).filter((r) => r.kind === "video").map((r) => r.platform);
  return vids.find((p) => t.includes(p)) ?? vids.find((p) => platformById(p).name.toLowerCase().split(/[\s()]+/).some((w) => w.length > 3 && !["video", "instagram", "facebook", "youtube"].includes(w) && t.includes(w)))
    ?? vids.find((p) => t.includes(platformById(p).name.toLowerCase()));
}

// ---------------------------------------------------------------- the on-screen text as subtitles, timed to the shots as the pack lays them out
const ts = (sec: number) => { const ms = Math.round(sec * 1000), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60; return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(ms % 1000).padStart(3, "0")}`; };
/** The pack's timeline: every shot and the ending. Days made before the panel layout have text scenes; their words go on the shot that followed. */
export function packTimeline(plan: EditPlan): { slot: EditSlot; start: number; dur: number; text: string[] }[] {
  const out: { slot: EditSlot; start: number; dur: number; text: string[] }[] = []; let t = 0, carry: string[] = [];
  for (const s of plan.slots) {
    if (s.role === "card") { carry = s.text; continue; }
    out.push({ slot: s, start: +t.toFixed(3), dur: s.dur, text: (carry.length ? carry : s.text).filter(Boolean) }); t += s.dur; carry = [];
  }
  return out;
}
export function srt(plan: EditPlan): string {
  const said = packTimeline(plan).filter((x) => x.text.length && x.slot.role !== "end").reduce<{ start: number; dur: number; text: string[] }[]>((l, x) => { const p = l.at(-1); if (p && p.text.join() === x.text.join() && Math.abs(p.start + p.dur - x.start) < 0.05) p.dur += x.dur; else l.push({ start: x.start, dur: x.dur, text: x.text }); return l; }, []);
  return said.map((x, i) => `${i + 1}\n${ts(x.start)} --> ${ts(x.start + x.dur - 0.05)}\n${x.text.join("\n")}\n`).join("\n");
}

/** One clean shot (no text, no logo) at the platform's size, cut and framed like the agents' edit. */
async function shotFile(plan: EditPlan, s: EditSlot, a: ContentAsset, out: string, tone: Tone, tmp: string) {
  const W = even(plan.w), H = even(plan.h), d = s.dur.toFixed(3), fps = 30, lut = path.join(tmp, `${path.basename(out)}.cube`);
  if (tone.glow || tone.lift) fs.writeFileSync(lut, cube(tone));
  const grade = tone.glow || tone.lift ? `format=gbrp,lut3d=file='${lut.replace(/\\/g, "/").replace(/:/g, "\\:")}',format=yuv420p` : "null";
  // the shot stands where it stands in the agents' cut: full screen, or (footage of another shape) above the dark ground that holds the words
  const L = layout(plan, s), at = L.photo, aw = even(at.w), ah = even(at.h), fit = `scale=${aw}:${ah}:force_original_aspect_ratio=increase:flags=lanczos,crop=${aw}:${ah}${aw === W && ah === H ? "" : `,pad=${W}:${H}:${at.x}:${at.y}:color=${L.ground.replace("#", "0x")}`}`;
  const still = s.still || a.kind === "image";
  const input = a.kind === "image" ? ["-loop", "1", "-framerate", String(fps), "-t", d, "-i", mediaPath(a.file)]
    : still ? ["-ss", s.start.toFixed(3), "-i", mediaPath(a.file)] : ["-ss", s.start.toFixed(3), "-t", d, "-i", mediaPath(a.file)];
  const vf = a.kind !== "image" && still ? `trim=end_frame=1,loop=${Math.round(s.dur * fps)}:1:0,${fit},setsar=1,fps=${fps},format=yuv420p,${grade}` : `${fit},setsar=1,fps=${fps},trim=duration=${d},setpts=PTS-STARTPTS,format=yuv420p,${grade}`;
  const audio = !still && a.hasAudio ? ["-c:a", "aac", "-b:a", "160k"] : ["-an"];
  const melt = s.melt && L.shade ? `${out}.png` : ""; if (melt) fs.writeFileSync(melt, png(L.shade!));
  await ffmpeg([...input, ...(melt ? ["-i", melt] : []), "-filter_complex", melt ? `[0:v]${vf}[c];[c][1:v]overlay=0:0,format=yuv420p[v]` : `[0:v]${vf}[v]`, "-map", "[v]", ...(audio[0] === "-an" ? [] : ["-map", "0:a?"]), "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", "-r", String(fps), ...audio, "-t", d, "-movflags", "+faststart", "-y", out]);
}

function readme(d: ContentDay, r: Render, files: { name: string; dur?: number; text?: string[] }[], nums: Map<string, number>): string {
  const pl = platformById(r.platform), plan = r.plan;
  return [
    `CapCut pack: ${d.title} (${d.date})`, `Platform: ${pl.name}, ${plan.w}x${plan.h} (${pl.ratio}), ${pl.secMin ?? 0} to ${pl.secMax ?? 60} seconds.`,
    `Keep text and stickers out of the top ${pl.safeTop} px and the bottom ${pl.safeBottom} px: the app covers them there.`, "",
    "Contents",
    ...files.map((f) => `- ${f.name}${f.dur ? `  ${f.dur.toFixed(2)} s` : ""}${f.text?.length ? `  text: "${f.text.join(" / ")}"` : ""}`), "",
    "In CapCut Desktop",
    `1. New project, ratio ${pl.ratio}. Import the files in shots/ and put them on the timeline in name order (01, 02, ...). endcard.png goes last, ${r.plan.slots.at(-1)?.dur.toFixed(1)} s.`,
    "2. Music: put music.* on the audio track (if it is in the pack). The shots keep their own sound; mute it if you use the music.",
    `3. Captions: import captions_${plan.lang}.srt (Captions / Text panel, import local captions), then style them. The timing already matches the shots.`,
    "4. Logo (optional): logo.png in a top corner, small.",
    "5. Polish: transitions, effects, caption style, colour. reference.mp4 is the agents' cut, for timing and order.",
    `6. Export: MP4, ${plan.w}x${plan.h}, 30 fps, ${pl.secMin ?? 0} to ${pl.secMax ?? 60} s.`,
    `7. Send the exported MP4 to the content bot as a File with the caption "final${r.platform === d.platforms.find((p) => platformById(p.platform).kind === "video")?.platform ? "" : ` ${r.platform}`}" (Telegram lets bots take up to 20 MB: choose a lower bit rate in CapCut's export, or upload it on the Content page, up to 300 MB). The agents measure it before your OK.`, "",
    "Text, stickers and effects you add in CapCut are not checked by the agents (they check length, size, shape, loudness and black frames). The post captions in captions/ still come from the agents.",
    `Footage numbers used: ${[...new Set(plan.slots.map((s) => s.assetId).filter((x): x is string => !!x))].map((id) => `#${nums.get(id) ?? "?"}`).join(", ") || "none"}.`,
  ].join("\n") + "\n";
}

/** Instructions to paste into a computer-use assistant on the owner's Mac. */
export function computerUsePrompt(d: ContentDay, r: Render, zipName: string): string {
  const pl = platformById(r.platform);
  return [
    `Polish today's KrakaCoal video in CapCut Desktop. The pack is ~/Downloads/${zipName}.`,
    "1. Unzip it in Downloads. Read README.txt first.",
    `2. In CapCut: new project, ratio ${pl.ratio}. Import everything in shots/ plus endcard.png and music.* (if present).`,
    "3. Put the shots on the timeline in file-name order, then endcard.png at the end with the length given in README.txt.",
    `4. Import captions_${r.plan.lang}.srt as captions. Style: bold white text, no outline, no box, on the calm lower part of the picture (or the dark area below the footage), kept out of the top and bottom areas named in README.txt.`,
    "5. Put the music on the audio track at a comfortable level, fade it out over the last second, and mute the shots' own sound.",
    "6. Add simple cut transitions only where they help; no stickers or extra text unless I ask.",
    `7. Export MP4, ${r.plan.w}x${r.plan.h}, 30 fps, to Downloads as KrakaCoal_${d.date}_${r.platform}_final.mp4. Stop and tell me when done; do not post anything.`,
  ].join("\n") + "\n";
}

/** Builds (or reuses) the CapCut pack for one platform. Returns the ZIP's media path. */
export async function capcutPack(s: Store, d: ContentDay, platform?: PlatformId): Promise<{ file: string; bytes: number; platform: PlatformId; name: string }> {
  const r = videoRender(d, platform); if (!r) throw new Error(platform ? `No finished video for ${platformById(platform).name} today` : "There is no finished video yet. Wait for the preview.");
  const lib = s.contentAssets ?? [], nums = numbers(lib), plan = r.plan, name = `KrakaCoal_${d.date}${d.slot ? `_${d.slot}` : ""}_${r.platform}_capcut.zip`;
  const lost = lib.filter((a) => a.gone && (a.id === plan.musicId || plan.slots.some((x) => x.assetId === a.id))); if (lost.length) throw new Error(`${lost.map((a) => `#${nums.get(a.id)}`).join(", ")} was erased from the library, so a CapCut pack of this video cannot be made any more. The finished video is still there.`);
  ensureDirs(); const outDir = path.join(dirs.packages, `${d.date}${d.slot ? `-${d.slot}` : ""}`, "capcut"); fs.mkdirSync(outDir, { recursive: true });
  const out = path.join(outDir, `${d.chosen}-${r.platform}.zip`);
  if (fs.existsSync(out)) return { file: rel(out), bytes: fs.statSync(out).size, platform: r.platform, name };
  const tmp = fs.mkdtempSync(path.join(dirs.tmp, "capcut-")), files: { name: string; data: Buffer }[] = [], listed: { name: string; dur?: number; text?: string[] }[] = [];
  try {
    let i = 0;
    for (const x of packTimeline(plan)) {
      if (x.slot.role === "end") {
        const end = lib.find((y) => y.id === x.slot.assetId), card = await sharp((await renderImage(plan, x.slot, end, { logo: await brandOf(logoFile(contentSettings(s).logo)) })).data).png().toBuffer(); files.push({ name: "endcard.png", data: card }); listed.push({ name: "endcard.png", dur: x.dur, text: x.text }); continue;
      }
      const a = lib.find((y) => y.id === x.slot.assetId); i++;
      const nm = `shots/${String(i).padStart(2, "0")}_${x.slot.role}${a ? `_n${nums.get(a.id)}` : ""}.mp4`;
      if (!a) continue;
      const f = path.join(tmp, `${i}.mp4`); await shotFile(plan, x.slot, a, f, await toneOf(a, x.slot.start, plan.params), tmp); files.push({ name: nm, data: fs.readFileSync(f) }); listed.push({ name: nm, dur: x.dur, text: x.text });
    }
    const music = lib.find((a) => a.id === plan.musicId);
    if (music) { const ext = music.file.split(".").pop(); files.push({ name: `music.${ext}`, data: fs.readFileSync(mediaPath(music.file)) }); listed.push({ name: `music.${ext}` }); }
    files.push({ name: `captions_${plan.lang}.srt`, data: Buffer.from(srt(plan)) }); listed.push({ name: `captions_${plan.lang}.srt` });
    const logo = logoFile(contentSettings(s).logo); if (logo) { files.push({ name: "logo.png", data: await sharp(logo).png().toBuffer() }); listed.push({ name: "logo.png" }); }
    files.push({ name: "reference.mp4", data: fs.readFileSync(mediaPath(r.polished?.original ?? r.file)) }); listed.push({ name: "reference.mp4" });
    for (const c of captionsFor(s, d, r.platform)) { files.push({ name: `captions/post_caption_${c.lang}.txt`, data: Buffer.from(c.text + "\n") }); listed.push({ name: `captions/post_caption_${c.lang}.txt` }); }
    files.push({ name: "computer_use_prompt.txt", data: Buffer.from(computerUsePrompt(d, r, name)) }); listed.push({ name: "computer_use_prompt.txt" });
    files.unshift({ name: "README.txt", data: Buffer.from(readme(d, r, listed, nums)) });
    const z = zip(files); fs.writeFileSync(out, z);
    return { file: rel(out), bytes: z.length, platform: r.platform, name };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// ---------------------------------------------------------------- the polished file coming back
export interface PolishCheck { ok: boolean; fails: string[]; notes: string[]; measured?: Measured }
/** What the agents can check on a file finished in CapCut: length, size, shape, loudness, black frames. Not the words or effects added there. */
export function checkPolished(platform: PlatformId, m: Measured & { hasVideo?: boolean }): PolishCheck {
  const pl = platformById(platform), fails: string[] = [], notes: string[] = [], min = pl.secMin ?? 0, max = pl.secMax ?? 60;
  if (m.hasVideo === false || !m.duration) fails.push("No video found in the file");
  else {
    if (m.duration < min - 0.3) fails.push(`It is ${m.duration.toFixed(1)} s; ${pl.name} needs at least ${min} s`);
    if (m.duration > max + 0.3) fails.push(`It is ${m.duration.toFixed(1)} s; ${pl.name} allows at most ${max} s`);
  }
  if (m.w && m.h) {
    const want = pl.w / pl.h, got = m.w / m.h;
    if (Math.abs(got / want - 1) > 0.02) fails.push(`The shape is ${m.w}x${m.h}; ${pl.name} needs ${pl.ratio} (${pl.w}x${pl.h}). Set the CapCut project ratio to ${pl.ratio}`);
    else if (Math.min(m.w, m.h) < 720) fails.push(`It is ${m.w}x${m.h}; export at least 720p, 1080p is best`);
    else if (Math.min(m.w, m.h) < Math.min(pl.w, pl.h)) notes.push(`It is ${m.w}x${m.h}; ${pl.w}x${pl.h} looks sharper`);
  }
  if (m.hasAudio === false) notes.push("There is no sound in the file");
  else if (m.loudness !== undefined && (m.loudness < -20 || m.loudness > -9)) notes.push(`Loudness is ${m.loudness} LUFS; the agents' cuts are at -14, so this will sound ${m.loudness < -20 ? "quieter" : "louder"} than other posts`);
  if ((m.blackSec ?? 0) > 1) notes.push(`${m.blackSec} s of black frames`);
  return { ok: !fails.length, fails, notes, measured: m };
}

/** Takes a polished file for a platform while the day waits for the owner's OK. A file that fails the checks is not used. */
export async function acceptPolished(dayId: string, platform: PlatformId | undefined, data: Buffer, name: string, by: string): Promise<PolishCheck & { platform?: PlatformId }> {
  const d0 = (load().contentDays ?? []).find((x) => x.id === dayId); if (!d0) return { ok: false, fails: ["No content for that day"], notes: [] };
  if (d0.status !== "awaiting-owner") return { ok: false, fails: [d0.status === "approved" || d0.status === "done" ? "This day is already approved; a polished file must come before your OK" : "There is no final edit waiting for your OK yet"], notes: [] };
  const r0 = videoRender(d0, platform); if (!r0) return { ok: false, fails: [platform ? `No video for ${platformById(platform).name} in today's edit` : "No video in today's edit"], notes: [] };
  const ext = (name.toLowerCase().split(".").pop() ?? "").replace(/[^a-z0-9]/g, "");
  if (!["mp4", "m4v"].includes(ext)) return { ok: false, fails: [`Export as MP4 from CapCut (this file is .${ext || "unknown"})`], notes: [], platform: r0.platform };
  ensureDirs(); const dir = path.join(dirs.renders, dayId, "polished"); fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${r0.platform}-${Date.now()}.mp4`); fs.writeFileSync(file, data);
  let res: PolishCheck;
  try { const pr = await probe(file); res = checkPolished(r0.platform, { ...(pr.hasVideo ? await measureVideo(file, r0.plan) : { bytes: data.length, w: 0, h: 0 }), hasVideo: pr.hasVideo }); }
  catch (e) { res = { ok: false, fails: [`Could not read the file: ${(e as Error).message.slice(0, 120)}`], notes: [] }; }
  if (!res.ok) { fs.rmSync(file, { force: true }); return { ...res, platform: r0.platform }; }
  const thumb = path.join(dir, `${r0.platform}-${Date.now()}.jpg`); fs.writeFileSync(thumb, await frameAt(file, Math.min(1, (res.measured?.duration ?? 3) / 3), 540).catch(() => Buffer.alloc(0)));
  transact((s) => {
    const d = s.contentDays!.find((x) => x.id === dayId)!, v = d.versions.find((x) => x.id === d.chosen)!, r = v.renders.find((x) => x.platform === r0.platform)!, old = r.file;
    // a channel that shares this file (Facebook reel and Instagram reel) gets the polished one too
    for (const y of v.renders.filter((z) => z === r || z.file === old)) { y.polished = { at: new Date().toISOString(), by, original: y.polished?.original ?? old, notes: res.notes }; y.file = rel(file); y.thumb = rel(thumb); y.measured = res.measured; }
    const name = platformById(r.platform).name;
    d.log.push({ t: new Date().toISOString(), who: by === "owner" ? "Owner" : by, text: `${name}: replaced with a file polished in CapCut (${res.measured?.duration?.toFixed(1)} s, ${res.measured?.w}x${res.measured?.h}${res.measured?.loudness !== undefined ? `, ${res.measured.loudness} LUFS` : ""}). Text and effects added in CapCut were not reviewed by the agents.` });
    const p = s.proposals.find((x) => x.id === d.proposalId);
    if (p?.status === "pending" && !/Polished in CapCut/.test(p.detail ?? "")) p.detail = `${p.detail ?? ""} Polished in CapCut by the owner; text and effects added there were not reviewed by the agents.`.trim();
    audit(s, by, "content.polished", `${d.date} ${r.platform}: ${r.file} (${res.measured?.duration?.toFixed(1)} s, ${res.measured?.w}x${res.measured?.h})`);
  });
  return { ...res, platform: r0.platform };
}
