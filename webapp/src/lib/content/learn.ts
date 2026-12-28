/** What the studio learns over time, pure.
 *  1. Results: the owner's decisions on each day (approved first time, approved after changes, skipped) and, once Meta returns them,
 *     reach and interactions of the posts KCMAS published. These move the daily topic score for a line or an angle a little, never decide it.
 *  2. Taste: edit settings the owner asked for in a change request (bigger footage, slower text, no music...) stay for the next days. */
import type { Store } from "../types";
import type { PlatformId } from "../agents/content";
import type { AngleId, ContentDay, EditParams, StyleMemory } from "./types";
import type { LineId } from "./lines";

const DAY = 86400000;
export const LEARN_DAYS = 60;

/** One day's outcome as a number: +1 approved as delivered, +0.5 approved after changes, -0.5 skipped or rejected. Undecided days count 0. */
export function outcome(d: Pick<ContentDay, "status" | "feedback" | "proposalId"> & { auto?: boolean }): number | null {
  if (d.auto && !d.feedback.length && d.status !== "skipped") return null;        // the standing OK is not a judgement of this edit
  if (d.status === "approved" || d.status === "done") return d.feedback.length ? 0.5 : 1;
  if (d.status === "skipped" && d.proposalId) return -0.5;               // only days that reached the owner; a skipped brief says nothing about the edit
  return null;
}

/** Interactions per person reached, over every post that has numbers. */
export const engagement = (x: { reach?: number; interactions?: number }) => (x.reach && x.reach > 0 && x.interactions !== undefined ? x.interactions / x.reach : null);

export interface Signal { score: number; n: number; why: string }
/** How a line or an angle has done lately: owner decisions plus post engagement against the median. */
export function performance(days: ContentDay[], date: string, key: { line?: LineId; angle?: AngleId }, label: string): Signal | null {
  const recent = days.filter((d) => d.date < date && Date.parse(date) - Date.parse(d.date) <= LEARN_DAYS * DAY);
  const all = recent.flatMap((d) => Object.values(d.insights ?? {}).map((x) => engagement(x ?? {})).filter((x): x is number => x !== null)).sort((a, b) => a - b);
  const median = all.length ? all[Math.floor(all.length / 2)] : null;
  const mine = recent.filter((d) => (!key.line || d.line === key.line) && (!key.angle || d.angle === key.angle));
  const decided = mine.map(outcome).filter((x): x is number => x !== null);
  const eng = mine.flatMap((d) => Object.values(d.insights ?? {}).map((x) => engagement(x ?? {})).filter((x): x is number => x !== null));
  const why: string[] = [], parts: [number, number][] = [];               // [value, weight]
  if (decided.length) {
    const ok = mine.filter((d) => (outcome(d) ?? 0) > 0).length, no = mine.filter((d) => outcome(d) === -0.5).length;
    parts.push([decided.reduce((a, b) => a + b, 0) / decided.length, 0.6]); why.push(`you approved ${ok} of ${ok + no}`);
  }
  if (eng.length && median !== null && median > 0) {
    const avg = eng.reduce((a, b) => a + b, 0) / eng.length;
    parts.push([Math.max(-1, Math.min(1, avg / median - 1)), 0.4]); why.push(`${(avg * 100).toFixed(1)}% interactions per reach vs ${(median * 100).toFixed(1)}% typical`);
  }
  if (!parts.length) return null;
  const score = parts.reduce((a, [v, w]) => a + v * w, 0) / parts.reduce((a, [, w]) => a + w, 0);
  const n = mine.filter((d) => outcome(d) !== null || Object.keys(d.insights ?? {}).length).length, weight = Math.min(1, n / 3);   // one day is a hint, three are a pattern
  return { score: +(Math.max(-1, Math.min(1, score)) * weight * 0.8).toFixed(3), n, why: `${label}: ${why.join(", ")}` };
}

// ---------------------------------------------------------------- taste
/** The parts of an edit that are taste and carry over; per-day fixes (shots to avoid, a different opening) do not. */
export const TASTE_KEYS = ["pace", "brightness", "textScale", "music", "frame", "cards", "cardSec", "glow", "look"] as const;
type TasteKey = (typeof TASTE_KEYS)[number];

/** Records what a change request changed, so the next days start from it. */
export function learnTaste(style: StyleMemory | undefined, before: EditParams, after: EditParams, text: string, understood: string[], t = new Date().toISOString()): StyleMemory {
  const out: StyleMemory = { params: { ...(style?.params ?? {}) }, notes: [...(style?.notes ?? [])] };
  let changed = false;
  for (const k of TASTE_KEYS) if (before[k] !== after[k] && after[k] !== undefined) { (out.params as Record<TasteKey, unknown>)[k] = after[k]; changed = true; }
  if (changed) { out.notes.unshift({ t, text: text.slice(0, 200), understood }); out.notes = out.notes.slice(0, 12); }
  return out;
}
/** Plain words for the owner: what the studio now does by default because of earlier requests. */
export function tasteText(style: StyleMemory | undefined): string[] {
  const p = style?.params ?? {}, out: string[] = [];
  if (p.look === "box") out.push("words on a plain dark box, hard cuts"); if (p.frame === "fill") out.push("footage fills the screen (cropped)"); if (p.frame === "framed") out.push("footage shown whole on a blurred background");
  if (p.cards === false) out.push(p.look === "box" ? "words on the footage, no panel" : "no text scenes"); if (p.cards && p.cardSec) out.push(`words held for ${p.cardSec} s`);
  if (p.textScale && p.textScale !== 1) out.push(`text ${p.textScale > 1 ? "bigger" : "smaller"} (x${p.textScale})`);
  if (p.pace && p.pace !== 1) out.push(`${p.pace > 1 ? "faster" : "slower"} cuts (x${p.pace})`);
  if (p.brightness) out.push(p.brightness > 0 ? "brighter footage" : "darker footage");
  if (p.music === false) out.push("no music, natural sound");
  return out;
}

/** Posts worth reading numbers for: Instagram feed posts and reels KCMAS published 1 to 14 days ago, not read in the last 3 days. Stories expire. */
export function insightsDue(s: Pick<Store, "contentDays">, now = Date.now()): { dayId: string; platform: PlatformId; id: string }[] {
  const out: { dayId: string; platform: PlatformId; id: string }[] = [];
  for (const d of s.contentDays ?? []) for (const [p, x] of Object.entries(d.published ?? {}) as [PlatformId, { t: string; id?: string }][]) {
    if (!x?.id || !["ig-feed", "ig-reel"].includes(p)) continue;
    const age = now - Date.parse(x.t), last = d.insights?.[p]; if (age < DAY || age > 14 * DAY) continue;
    if (last && now - Date.parse(last.at) < 3 * DAY) continue;
    out.push({ dayId: d.id, platform: p, id: x.id });
  }
  return out;
}
