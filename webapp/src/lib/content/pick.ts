/** Footage the owner chooses, pure: library numbers, reading "3 2 1 7 first 3", and clip numbers inside a change request.
 *  Every asset has a fixed number (#1 is the oldest upload). A deleted file leaves its record behind, so a number never moves to another file. */
import type { ContentAsset, FootagePick, ShotType } from "./types";
import { SHOT_TYPES } from "./types";
import { LINES, type LineId } from "./lines";

/** The server's local date (YYYY-MM-DD) of a timestamp, the same clock as the content day. */
export const localDay = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

/** Why the editor cannot use a file even when the owner picks it; null when it can. */
export function whyNotUsable(a: ContentAsset): string | null {
  if (a.archived) return "it is in the bin";
  if (!a.rights) return "you have not confirmed you may use it";
  if (a.quality.level === "bad") return `its quality check failed (${a.quality.flags[0] ?? "not usable"})`;
  return null;
}

/** The owner's order with the opening shot first. */
export const ownerOrder = (fp: Pick<FootagePick, "ids" | "first">) => fp.first && fp.ids.includes(fp.first) ? [fp.first, ...fp.ids.filter((x) => x !== fp.first)] : [...fp.ids];

/** Fixed library numbers: oldest upload is #1. */
export function numbers(library: ContentAsset[]): Map<string, number> {
  const order = [...library].sort((a, b) => a.uploadedAt.localeCompare(b.uploadedAt) || a.id.localeCompare(b.id));
  return new Map(order.map((a, i) => [a.id, i + 1]));
}
export function byNumber(library: ContentAsset[], n: number): ContentAsset | undefined {
  const nums = numbers(library); return library.find((a) => nums.get(a.id) === n);
}

const FIRST_N = /\b(?:first|opening|open with|start with|pertama|pembuka|awal|buka dengan)\s*(?:clip|klip|shot|no\.?|nomor|#)?\s*#?(\d{1,4})\b/i;
const N_FIRST = /#?(\d{1,4})\s*(?:first|as (?:the )?opening|(?:untuk |sebagai )?(?:pembuka|di awal))\b/i;
const PLUS = /(\+\s*(lib(rary)?)?|\bplus\b|\bfill( (gaps )?from (the )?library)?\b|\btambah(an)? (dari )?(library|pustaka)\b)/g;
/** A reply that picks footage: numbers in order, optionally "first N" and "+ library". Anything with other words is not a pick (returns null). */
export function parsePicks(text: string): { nums: number[]; first?: number; plus: boolean } | null {
  const t = text.trim().toLowerCase();
  const plus = new RegExp(PLUS.source).test(t);
  const re = /\d\s*(untuk|sebagai)\s+(pembuka|awal)|\d\s+as (the )?opening/.test(t) || !FIRST_N.test(t) ? N_FIRST : FIRST_N, f = t.match(re), first = f ? +f[1] : undefined;
  const rest = t.replace(re, " ").replace(PLUS, " ").replace(/\b(use|pakai|clips?|klip|and|dan|only|hanya|no\.?|nomor)\b/g, " ").replace(/[#,;.&]/g, " ").trim();
  if (rest && !/^[\d\s]+$/.test(rest)) return null;
  const nums = rest ? rest.split(/\s+/).map(Number).filter((n) => n > 0) : [];
  if (first && !nums.includes(first)) nums.unshift(first);
  if (!nums.length) return null;
  return first ? { nums: [...new Set(nums)], first, plus } : { nums: [...new Set(nums)], plus };
}

/** Clip numbers in a change request: "tanpa klip 4", "pakai klip 2 untuk pembuka", "only clip 1 and 3". Null when none is named. */
export function footageFeedback(text: string): { remove: number[]; first?: number; only?: number[] } | null {
  const t = text.toLowerCase(), out: { remove: number[]; first?: number; only?: number[] } = { remove: [] };
  const list = (s: string) => [...s.matchAll(/#?(\d{1,4})/g)].map((m) => +m[1]);
  const only = t.match(/\b(?:only|just|hanya|cuma)\s+(?:use\s+|pakai\s+)?(?:clips?|klip|shots?|files?|#)\s*#?(\d{1,4}(?:\s*(?:,|and|dan|&|\s)\s*#?\d{1,4})*)/);
  if (only) out.only = list(only[1]);
  for (const m of t.matchAll(/\b(?:without|no|remove|drop|not|tanpa|buang|hapus|jangan pakai)\s+(?:the\s+)?(?:clips?|klip|shots?|files?|#)\s*#?(\d{1,4}(?:\s*(?:,|and|dan|&)\s*#?\d{1,4})*)/g)) out.remove.push(...list(m[1]));
  const f = t.match(/\b(?:use|pakai|open with|start with|buka dengan|mulai dengan)\s+(?:clip|klip|shot|#)\s*#?(\d{1,4})\s*(?:as (?:the )?opening|first|for (?:the )?opening|untuk (?:pembuka|awal)|sebagai pembuka|di awal)?/)
    ?? t.match(/\b(?:clip|klip|shot|#)\s*#?(\d{1,4})\s+(?:as (?:the )?opening|first|for (?:the )?opening|untuk (?:pembuka|awal)|sebagai pembuka|di awal)/);
  if (f && (/open|first|pembuka|awal|mulai/.test(f[0]))) out.first = +f[1];
  return out.only || out.remove.length || out.first ? out : null;
}

/** Library footage that can be picked, newest first. Filter by product line (or "all" for every line) and shot type. */
export function candidates(library: ContentAsset[], o: { line?: LineId | "any"; shot?: ShotType; music?: boolean } = {}): ContentAsset[] {
  return library.filter((a) => !whyNotUsable(a) && (o.music ? true : a.kind !== "music") && (!o.line || o.line === "any" || a.line === o.line || a.line === "all") && (!o.shot || a.shot === o.shot))
    .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt) || b.id.localeCompare(a.id));
}

/** Reads "/footage <filter>": a product line or a shot type by id or by a word of its name. */
export function readFilter(arg: string): { line?: LineId | "any"; shot?: ShotType } | null {
  const t = arg.trim().toLowerCase(); if (!t) return {};
  if (/^(all|semua|any)$/.test(t)) return { line: "any" };
  const line = LINES.find((l) => l.id === t || l.name.toLowerCase().split(/[\s()]+/).includes(t));
  if (line) return { line: line.id };
  const shot = SHOT_TYPES.find((s) => s.id === t || s.name.toLowerCase().split(/[\s/]+/).includes(t));
  if (shot) return { line: "any", shot: shot.id };
  return null;
}

/** One line per asset for lists: "#12 Ember / glow · clip 8.0 s · Coconut shisha · ember.mp4 · new". */
export function describe(a: ContentAsset, no: number | undefined, today?: string): string {
  const shot = SHOT_TYPES.find((s) => s.id === a.shot)?.name ?? a.shot, line = a.line === "all" ? "all lines" : LINES.find((l) => l.id === a.line)?.name ?? a.line;
  const kind = a.kind === "video" ? `clip ${(a.duration ?? 0).toFixed(1)} s` : a.kind === "image" ? "photo" : `music ${(a.duration ?? 0).toFixed(0)} s`;
  const isNew = today && localDay(a.uploadedAt) === today ? " · new" : "";
  return `#${no ?? "?"} ${a.kind === "music" ? "Music" : shot} · ${kind} · ${line} · ${a.original.slice(0, 40)}${a.quality.level === "warn" ? " · (quality note)" : ""}${isNew}`;
}
