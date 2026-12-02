/** The review board's experts beyond the checklists in review.ts:
 *  Linguist      every caption in a language other than English goes through the Linguist agent (rules always; a language model when one is set).
 *  Brand         the logo is there and clear of the text, and no footage carries an old watermark or another company's logo.
 *  Visual check  a model that reads images looks at the footage once per file (watermarks, other logos, blur) and at frames of the final cut
 *                (text readable, not cut off). Off without AI_MODEL_VISION: the board then says the look was skipped, it never claims a pass.
 *  Results of model calls are cached (per file, per caption) so a revision round does not pay twice. */
import fs from "node:fs";
import type { Settings, Product } from "../types";
import { platformById, caption, LANGS, type LangId } from "../agents/content";
import { reviewCaption, ruleChecks, type Report } from "../agents/linguist";
import { mediaEndpoint, askImages, type MediaEndpoint } from "../ai/media";
import { withBrief } from "../agents/briefs";
import { overlaySvg, logoSpot } from "./overlay";
import { frameAt } from "./media";
import { assetFile } from "./library";
import type { Check, ContentAsset, ContentDay, Render, Review, Role } from "./types";

const c = (id: string, ok: boolean, level: Check["level"], note: string): Check => ({ id, ok, level, note });
const score = (checks: Check[]) => Math.max(0, +(5 - checks.filter((x) => !x.ok && x.level === "fail").length * 2 - checks.filter((x) => !x.ok && x.level === "warn").length * 0.5).toFixed(1));
export const boardReview = (role: Role, variant: "A" | "B", checks: Check[]): Review => ({ role, variant, checks, score: score(checks), pass: !checks.some((x) => !x.ok && x.level === "fail"), notes: checks.filter((x) => !x.ok).map((x) => x.note) });
const assetsIn = (rs: Render[]) => [...new Set(rs.flatMap((r) => r.plan.slots.map((s) => s.assetId)).filter((x): x is string => !!x))];

// ---------------------------------------------------------------- Linguist
export type CaptionCache = Map<string, Report>;
/** One model review per language (on the longest caption), rule checks on every platform's caption. */
export async function linguistReview(rs: Render[], variant: "A" | "B", d: Pick<ContentDay, "langs">, p: Product, s: Settings, cache: CaptionCache, o: { review?: typeof reviewCaption } = {}): Promise<Review> {
  const out: Check[] = [], langs = d.langs.filter((l) => l !== "en"), plats = [...new Set(rs.map((r) => r.platform))].map(platformById).filter((x) => x.maxCaption > 0);
  if (!langs.length || !plats.length) return boardReview("Linguist", variant, [c("none", true, "warn", "English only")]);
  let modelRan = false;
  for (const l of langs) {
    const name = LANGS.find((x) => x.id === l)?.name ?? l, lead = [...plats].sort((a, b) => b.maxCaption - a.maxCaption)[0];
    const key = `${l}|${lead.id}|${caption(p, l, lead)}`;
    let r = cache.get(key);
    if (!r) { r = await (o.review ?? reviewCaption)(caption(p, l, lead), l, caption(p, "en", lead), lead, s); cache.set(key, r); }
    if (r.llm) modelRan = true;
    const hard = r.checks.filter((x) => !x.ok && (x.id.startsWith("claims") || x.id === "numbers" || x.id.startsWith("protected")));
    out.push(c(`${l}:hard`, !hard.length, "fail", `${name} caption: ${hard.map((x) => x.detail).join("; ")}`));
    const soft = r.checks.filter((x) => !x.ok && !hard.includes(x));
    out.push(c(`${l}:rules`, !soft.length, "warn", `${name} caption: ${soft.map((x) => x.detail).join("; ")}`));
    if (r.llm) {
      const low = Math.min(r.llm.adequacy, r.llm.fluency), fixed = r.finalText !== caption(p, l, lead);
      out.push(c(`${l}:meaning`, low >= 4 && !r.llm.issues.length, "warn", `${name} caption scored ${low}/5${r.llm.issues[0] ? `: "${r.llm.issues[0].quote.slice(0, 50)}" -> "${r.llm.issues[0].suggestion.slice(0, 60)}"` : ""}${fixed ? " (a corrected version is on the Content page)" : ""}`));
    }
    for (const pl of plats.filter((x) => x.id !== lead.id)) {                     // the short versions: rules only
      const bad = ruleChecks(caption(p, l, pl), l, pl, caption(p, "en", pl), s).filter((x) => !x.ok && (x.id.startsWith("claims") || x.id === "numbers" || x.id.startsWith("protected")));
      if (bad.length) out.push(c(`${l}:${pl.id}`, false, "fail", `${name} caption on ${pl.name}: ${bad.map((x) => x.detail).join("; ")}`));
    }
  }
  if (!modelRan) out.push(c("model", false, "warn", `Meaning and fluency of the ${langs.map((l) => LANGS.find((x) => x.id === l)?.name ?? l).join(", ")} captions were not checked by a language model (none set): have a native speaker look before posting`));
  return boardReview("Linguist", variant, out);
}

// ---------------------------------------------------------------- Visual check (a model that reads images)
export interface Look { watermark: boolean; foreignLogo: boolean; blurry: boolean; notes: string }
type F = NonNullable<Parameters<typeof askImages>[4]>["fetch"];
async function ask(ep: MediaEndpoint, task: string, system: string, images: Buffer[], text: string, f?: F): Promise<any> {
  const r = await askImages(task, withBrief("Content studio agent", system), images, text, { ep, fetch: f });
  if (!r.ok) throw new Error(r.error); return r.json;
}

const LOOK_SYSTEM = "You check footage before a charcoal exporter (brand KrakaCoal) uses it in social media posts. Look at the picture and reply with JSON only: "
  + '{"watermark": true if any watermark or text is stamped over the picture (including faint diagonal text, an app mark such as CapCut or TikTok, or an old "Kraka Coal Indonesia" stamp), '
  + '"foreign_logo": true if a logo or brand name of another company is visible on the product, packaging or background, "blurry": true if the main subject is out of focus or smeared, '
  + '"notes": one short sentence on what you saw}. Text that is part of the scene itself (a printed label on KrakaCoal boxes) is not a watermark.';
const smallJpeg = async (a: ContentAsset): Promise<Buffer> => {
  const file = assetFile(a);
  if (a.kind === "video") return frameAt(file, Math.max(0.5, (a.duration ?? 2) / 2), 768);
  const sharp = (await import("sharp")).default; return sharp(fs.readFileSync(file)).rotate().resize(768, 768, { fit: "inside" }).jpeg({ quality: 80 }).toBuffer();
};

/** Looks at every library file used in these renders that has not been looked at yet. Returns the looks to store on the assets. */
export async function lookAtAssets(rs: Render[], lib: ContentAsset[], o: { ep?: MediaEndpoint | null; fetch?: F; frame?: (a: ContentAsset) => Promise<Buffer> } = {}): Promise<{ id: string; look: Look; model: string }[] | { skipped: string }> {
  const ep = o.ep === undefined ? mediaEndpoint("vision") : o.ep; if (!ep) return { skipped: "no image model set (AI_MODEL_VISION in webapp/.env)" };
  const out: { id: string; look: Look; model: string }[] = [];
  for (const id of assetsIn(rs)) {
    const a = lib.find((x) => x.id === id); if (!a || a.vision) continue;
    try {
      const j = await ask(ep, "content.look.asset", LOOK_SYSTEM, [await (o.frame ?? smallJpeg)(a)], a.kind === "video" ? "A frame from the middle of a clip." : "A photo.", o.fetch);
      out.push({ id, model: ep.model, look: { watermark: !!j.watermark, foreignLogo: !!j.foreign_logo, blurry: !!j.blurry, notes: String(j.notes ?? "").slice(0, 200) } });
    } catch { /* one failed look is not a verdict; it is tried again on the next version */ }
  }
  return out;
}

export interface FrameLook { ok: boolean; issues: string[] }
const FRAME_SYSTEM = "You check frames of a short vertical social media video and a picture for a charcoal exporter before they are posted. For each frame, check that all text is fully readable "
  + '(not cut off at an edge, not too small, enough contrast), that text does not cover the logo in the top corner, and that nothing looks broken (black bars, stretched footage, a frozen glitch). Reply with JSON only: {"issues": [{"frame": number starting at 1, "problem": "one short sentence"}]}; an empty list when all is fine.';
/** Frames of the final cut: the middle of every slot with words, up to 5, from the lead video and the lead picture. */
export async function lookAtFinal(rs: Render[], o: { ep?: MediaEndpoint | null; fetch?: F; grab?: (file: string, sec: number) => Promise<Buffer> } = {}): Promise<FrameLook | { skipped: string }> {
  const ep = o.ep === undefined ? mediaEndpoint("vision") : o.ep; if (!ep) return { skipped: "no image model set (AI_MODEL_VISION in webapp/.env)" };
  const grab = o.grab ?? ((file: string, sec: number) => frameAt(file, sec, 540)), frames: Buffer[] = [], what: string[] = [];
  const vid = rs.find((r) => r.kind === "video" && r.file), img = rs.find((r) => r.kind === "image" && r.file);
  if (vid) { let t = 0; for (const s of vid.plan.slots) { if (s.text.length && frames.length < 4) { frames.push(await grab(vid.file, t + s.dur / 2)); what.push(`${platformById(vid.platform).name}, ${s.role}`); } t += s.dur; } }
  if (img) { frames.push(await grab(img.file, 0)); what.push(platformById(img.platform).name); }
  if (!frames.length) return { ok: true, issues: [] };
  try {
    const j = await ask(ep, "content.look.final", FRAME_SYSTEM, frames, `Frames in order: ${what.map((w, i) => `${i + 1}. ${w}`).join("; ")}.`, o.fetch);
    const issues = (Array.isArray(j.issues) ? j.issues : []).slice(0, 6).map((x: { frame?: number; problem?: string }) => `${what[(x.frame ?? 1) - 1] ?? "a frame"}: ${String(x.problem ?? "").slice(0, 140)}`);
    return { ok: !issues.length, issues };
  } catch (e) { return { skipped: `the image model failed (${(e as Error).message.slice(0, 80)})` }; }
}

export function visualReview(rs: Render[], variant: "A" | "B", lib: ContentAsset[], skipped: string | null, final?: FrameLook | { skipped: string }): Review {
  if (skipped) return boardReview("Visual check", variant, [c("skipped", false, "warn", `Visual check skipped: ${skipped}. Look at the preview yourself.`)]);
  const out: Check[] = [];
  for (const id of assetsIn(rs)) {
    const a = lib.find((x) => x.id === id); if (!a?.vision) { out.push(c(`${id}:unseen`, false, "warn", `${id} was not looked at (the model failed); look at it yourself`)); continue; }
    out.push(c(`${id}:blur`, !a.vision.blurry, "warn", `${id} looks blurry: ${a.vision.notes}`));
  }
  if (final && "skipped" in final) out.push(c("final", false, "warn", `Final frames not checked: ${final.skipped}`));
  else if (final) out.push(c("final", final.ok, "fail", `Final frames: ${final.issues.join("; ")}`));
  return boardReview("Visual check", variant, out.length ? out : [c("none", true, "warn", "Nothing to look at")]);
}

// ---------------------------------------------------------------- Brand
const OLD_MARK = /\b(watermark|capcut|tiktok logo|old logo)\b/i;
export function brandReview(rs: Render[], variant: "A" | "B", lib: ContentAsset[], logo: string | undefined): Review {
  const out: Check[] = [c("logo", !!logo, "fail", "No logo file: the brand mark is missing from every picture and clip")];
  for (const id of assetsIn(rs)) {
    const a = lib.find((x) => x.id === id); if (!a) continue;
    const stamped = !!a.vision?.watermark || OLD_MARK.test(a.note);
    out.push(c(`${id}:watermark`, !stamped, "fail", `${id} carries a watermark or old stamp${a.vision?.notes ? ` (${a.vision.notes})` : ""}: send the original without it`));
    out.push(c(`${id}:logo`, !a.vision?.foreignLogo, "fail", `${id} shows another company's logo or name${a.vision?.notes ? ` (${a.vision.notes})` : ""}`));
  }
  if (logo) for (const r of rs) {
    const L = logoSpot(r.plan), hit = r.plan.slots.filter((s) => s.role !== "card" && s.role !== "end" && s.text.length).flatMap((s) => overlaySvg(r.plan, r.kind === "image" ? { ...s, role: "hook", text: [s.text[0]] } : s).boxes)
      .some((b) => b.x < L.x + L.size && b.x + b.w > L.x && b.y < L.y + L.size && b.y + b.h > L.y);
    out.push(c(`${r.platform}:logospace`, !hit, "warn", `${platformById(r.platform).name}: text runs into the logo corner`));
  }
  return boardReview("Brand", variant, out);
}
