/** Asset library on disk: takes an upload, stores it, measures it and files it in the store. Server only. */
import fs from "node:fs";
import path from "node:path";
import type { Store } from "../types";
import { uid, audit } from "../store";
import { kindOf, refusedType, quality, duplicateOf, LIMITS } from "./assets";
import { analyse, dirs, ensureDirs, rel, sha256, mediaPath } from "./media";
import { isLine, type LineId } from "./lines";
import { dropSound } from "./hush";
import { numbers } from "./pick";
import { isShot, type ContentAsset, type ShotType } from "./types";

export interface Upload { name: string; data: Buffer; line: LineId | "all"; shot: ShotType; note?: string; rights: boolean; source?: ContentAsset["source"] }
export type IngestResult = { ok: true; asset: ContentAsset; warning?: string } | { ok: false; error: string; duplicateOf?: string };

/** Stores and measures an upload without touching the store (slow part). Exact duplicates of the given library are refused. */
export async function prepare(library: ContentAsset[], u: Upload): Promise<IngestResult> {
  const kind = kindOf(u.name); if (!kind) return { ok: false, error: refusedType(u.name) };
  if (u.data.length > LIMITS.maxBytes) return { ok: false, error: `File is ${(u.data.length / 1048576).toFixed(0)} MB; the limit is ${LIMITS.maxBytes / 1048576} MB. Trim the clip first.` };
  if (!isLine(u.line) && u.line !== "all") return { ok: false, error: "Choose a product line" };
  if (!isShot(u.shot)) return { ok: false, error: "Choose a shot type" };
  const hash = sha256(u.data);
  const same = duplicateOf({ sha256: hash, kind }, library); if (same) return { ok: false, error: `Already in the library as ${same.asset.original} (${same.asset.id})`, duplicateOf: same.asset.id };
  ensureDirs(); const id = uid("AS"), ext = (u.name.toLowerCase().split(".").pop() ?? "bin").replace(/[^a-z0-9]/g, ""), abs = path.join(dirs.assets, `${id}.${ext}`);
  fs.writeFileSync(abs, u.data);
  let facts: Awaited<ReturnType<typeof analyse>>;
  try { facts = await analyse(abs, kind, id); } catch (e) { fs.rmSync(abs, { force: true }); return { ok: false, error: `Could not read this file: ${(e as Error).message}` }; }
  const f = facts as Partial<{ w: number; h: number; duration: number; hasAudio: boolean; sharpness: number; brightness: number; dhash: string; thumb: string }>;
  let bytes = u.data.length; if (kind === "video" && f.hasAudio) await dropSound(abs).then((r) => { bytes = r.bytes; f.hasAudio = false; if (r.duration) f.duration = +r.duration.toFixed(2); }, () => undefined);   // a clip's own sound is not kept; if that fails now, it is tried again later and no video uses it
  const asset: ContentAsset = {
    id, kind, file: rel(abs), thumb: f.thumb, original: path.basename(u.name).slice(0, 120), bytes, sha256: hash, dhash: f.dhash,
    w: f.w, h: f.h, duration: f.duration, hasAudio: f.hasAudio, line: kind === "music" ? "all" : u.line, shot: kind === "music" ? "other" : u.shot, note: (u.note ?? "").slice(0, 300), rights: !!u.rights,
    uploadedAt: new Date().toISOString(), source: u.source ?? "upload", quality: quality({ kind, w: f.w, h: f.h, duration: f.duration, sharpness: f.sharpness, brightness: f.brightness, hasAudio: f.hasAudio, rights: !!u.rights }), used: [],
  };
  return { ok: true, asset };
}
/** Files a prepared asset in the store (fast). Checks duplicates again against the current library, adds the look-alike flag, writes the audit line. */
export function commit(s: Store, asset: ContentAsset): IngestResult {
  const lib = (s.contentAssets ??= []);
  const same = duplicateOf({ sha256: asset.sha256, kind: asset.kind }, lib); if (same) { fs.rmSync(mediaPath(asset.file), { force: true }); return { ok: false, error: `Already in the library as ${same.asset.original} (${same.asset.id})`, duplicateOf: same.asset.id }; }
  const near = duplicateOf({ sha256: asset.sha256, dhash: asset.dhash, kind: asset.kind }, lib);
  if (near) asset.quality = { ...asset.quality, flags: [...asset.quality.flags, `Looks like ${near.asset.original} (${near.asset.id})`], level: asset.quality.level === "good" ? "warn" : asset.quality.level };
  lib.unshift(asset);
  audit(s, "Asset manager", "asset.added", `${asset.id} (${asset.source}): ${asset.kind}, ${asset.line}, ${asset.shot}, ${asset.quality.level}${asset.quality.flags.length ? ` (${asset.quality.flags.join("; ")})` : ""}`);
  return { ok: true, asset, warning: near ? `Looks like ${near.asset.original}` : undefined };
}
/** prepare + commit on the given store (tests, scripts). */
export async function ingest(s: Store, u: Upload): Promise<IngestResult> { const r = await prepare(s.contentAssets ?? [], u); return r.ok ? commit(s, r.asset) : r; }

/** Owner edits tags; quality flags that depend on tags (rights) are recomputed. Archiving hides an asset from the editor; files are kept. */
export function updateAsset(s: Store, id: string, patch: Partial<Pick<ContentAsset, "line" | "shot" | "note" | "rights" | "archived">>): ContentAsset {
  const a = (s.contentAssets ?? []).find((x) => x.id === id); if (!a) throw new Error("asset not found");
  if (patch.line !== undefined) { if (!isLine(patch.line) && patch.line !== "all") throw new Error("unknown product line"); a.line = patch.line; }
  if (patch.shot !== undefined) { if (!isShot(patch.shot)) throw new Error("unknown shot type"); a.shot = patch.shot; a.shotFixed = new Date().toISOString(); }
  if (patch.note !== undefined) a.note = String(patch.note).slice(0, 300);
  if (patch.archived !== undefined) a.archived = !!patch.archived;
  if (patch.rights !== undefined) a.rights = !!patch.rights;
  const keep = a.quality.flags.filter((f) => f.startsWith("Looks like"));
  const q = quality({ kind: a.kind, w: a.w, h: a.h, duration: a.duration, sharpness: a.quality.sharpness, brightness: a.quality.brightness, hasAudio: a.hasAudio, rights: a.rights });
  a.quality = { ...q, flags: [...q.flags, ...keep], level: q.level === "good" && keep.length ? "warn" : q.level };
  audit(s, "owner", "asset.updated", `${id}: ${Object.keys(patch).join(", ")}`);
  return a;
}
export const assetFile = (a: ContentAsset) => mediaPath(a.file);

// ---- the bin
export const BIN_DAYS = 30;
const wipe = (a: ContentAsset) => { for (const f of [a.file, a.thumb]) if (f) fs.rmSync(mediaPath(f), { force: true }); a.gone = true; a.archived = true; };
const nameOf = (a: ContentAsset, nums: Map<string, number>) => `#${nums.get(a.id)}`;
export interface BinResult { done: string[]; refused: string[]; note?: string }
/** Puts files in the bin. They leave the library at once and are erased after BIN_DAYS. Not possible while the editor may be using them; posts that are already
 *  made keep their picture, so the owner is told when a deleted file is in one that has not gone out. */
export function binAssets(s: Store, ids: string[], by = "owner"): BinResult {
  const lib = s.contentAssets ?? [], nums = numbers(lib), out: BinResult = { done: [], refused: [] }, waiting: string[] = [];
  for (const id of new Set(ids)) {
    const a = lib.find((x) => x.id === id); if (!a || a.archived) continue;
    const busy = (s.contentDays ?? []).some((d) => d.status === "editing" && (d.footage?.ids.includes(id) || (d.footage?.mode !== "only" && (a.line === d.line || a.line === "all"))));
    if (busy) { out.refused.push(`${nameOf(a, nums)} may be in the posts that are being edited right now. Try again when they are done.`); continue; }
    a.archived = true; a.deletedAt = new Date().toISOString(); out.done.push(id);
    for (const d of s.contentDays ?? []) {
      if (["awaiting-owner", "approved"].includes(d.status) && d.versions.find((v) => v.id === d.chosen)?.renders.some((r) => !d.packaged[r.platform] && (r.plan.musicId === id || r.plan.slots.some((x) => x.assetId === id)))) waiting.push(nameOf(a, nums));
      if (d.footage?.ids.includes(id)) { const left = d.footage.ids.filter((x) => x !== id); if (left.length) d.footage = { ...d.footage, ids: left, first: d.footage.first === id ? undefined : d.footage.first }; else delete d.footage; }
    }
    for (const x of lib) if (x.quality.flags.some((f) => f.startsWith("Looks like") && f.includes(`(${id})`))) { x.quality = { ...x.quality, flags: x.quality.flags.filter((f) => !f.includes(`(${id})`)) }; if (x.quality.level === "warn" && !x.quality.flags.length) x.quality.level = "good"; }
  }
  if (out.done.length) audit(s, by, "asset.deleted", `${out.done.length} file(s) to the bin: ${out.done.join(", ")}`.slice(0, 400));
  if (waiting.length) out.note = `${[...new Set(waiting)].join(", ")} ${new Set(waiting).size === 1 ? "is" : "are"} still in posts that have not gone out. If you do not want that, ask for a change under Today.`;
  return out;
}
export function restoreAssets(s: Store, ids: string[], by = "owner"): BinResult {
  const lib = s.contentAssets ?? [], nums = numbers(lib), out: BinResult = { done: [], refused: [] };
  for (const id of new Set(ids)) {
    const a = lib.find((x) => x.id === id); if (!a?.archived) continue; if (a.gone) { out.refused.push(`${nameOf(a, nums)} is erased and cannot come back.`); continue; }
    const same = lib.find((x) => !x.archived && x.sha256 === a.sha256); if (same) { out.refused.push(`${nameOf(a, nums)} is in the library again as ${nameOf(same, nums)}.`); continue; }
    a.archived = undefined; a.deletedAt = undefined; out.done.push(id);
  }
  if (out.done.length) audit(s, by, "asset.restored", `${out.done.length} file(s) back from the bin: ${out.done.join(", ")}`.slice(0, 400)); return out;
}
/** Erases files that are in the bin. Anything still in the library is left alone. */
export function eraseAssets(s: Store, ids: string[], by = "owner"): BinResult {
  const out: BinResult = { done: [], refused: [] }; for (const id of new Set(ids)) { const a = (s.contentAssets ?? []).find((x) => x.id === id); if (a?.archived && !a.gone) { wipe(a); out.done.push(id); } }
  if (out.done.length) audit(s, by, "asset.erased", `${out.done.length} file(s) erased for good: ${out.done.join(", ")}`.slice(0, 400)); return out;
}
/** What has been in the bin long enough. Files that were only hidden (no date) stay until the owner erases them. */
export const binDue = (s: Pick<Store, "contentAssets">, now = Date.now()) => (s.contentAssets ?? []).filter((a) => a.archived && !a.gone && a.deletedAt && now - Date.parse(a.deletedAt) > BIN_DAYS * 86400000).map((a) => a.id);
