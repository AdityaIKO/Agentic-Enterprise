/** The review board's experts beyond the checklists in review.ts:
 *  Linguist      every caption in a language other than English goes through the Linguist agent (rules always; a language model when one is set).
 *  Brand         the logo is there and clear of the text, and no footage carries an old watermark or another company's logo.
 *  Visual check  the creative director: a model that reads images looks at frames of the final cut together with their words (does the picture show
 *                what the words say, is the text readable, does it look like a serious company). The files themselves are looked at in sight.ts. Off without AI_MODEL_VISION: the board then says the look was skipped, it never claims a pass.
 *  Results of model calls are cached (per file, per caption) so a revision round does not pay twice. */
import fs from "node:fs";
import type { Settings, Product } from "../types";
import { platformById, LANGS, POSTED, type LangId, type PlatformId } from "../agents/content";
import { dayCaption, langsOf } from "./review";
import { reviewCaption, ruleChecks, type Report } from "../agents/linguist";
import { mediaEndpoint, askImages, type MediaEndpoint } from "../ai/media";
import { withBrief } from "../agents/briefs";
import { layout } from "./overlay";
import { frameAt, mediaPath } from "./media";
import { assetFile } from "./library";
import type { Check, ContentAsset, ContentDay, Render, Review, Role } from "./types";

const c = (id: string, ok: boolean, level: Check["level"], note: string): Check => ({ id, ok, level, note });
const score = (checks: Check[]) => Math.max(0, +(5 - checks.filter((x) => !x.ok && x.level === "fail").length * 2 - checks.filter((x) => !x.ok && x.level === "warn").length * 0.5).toFixed(1));
export const boardReview = (role: Role, variant: "A" | "B", checks: Check[]): Review => ({ role, variant, checks, score: score(checks), pass: !checks.some((x) => !x.ok && x.level === "fail"), notes: checks.filter((x) => !x.ok).map((x) => x.note) });
const assetsIn = (rs: Render[]) => [...new Set(rs.flatMap((r) => r.plan.slots.map((s) => s.assetId)).filter((x): x is string => !!x))];

// ---------------------------------------------------------------- Linguist
export type CaptionCache = Map<string, Report>;
/** One model review per language (on the longest caption), rule checks on every platform's caption. */
export async function linguistReview(rs: Render[], variant: "A" | "B", d: Pick<ContentDay, "langs" | "angle" | "date" | "params" | "copy" | "post">, p: Product, s: Settings, cache: CaptionCache, o: { review?: typeof reviewCaption } = {}): Promise<Review> {
  const out: Check[] = [], langs = [...new Set<LangId>([...langsOf(d), ...d.langs])].filter((l) => l !== "en"), plats = [...new Set(rs.map((r) => r.platform))].map(platformById).filter((x) => x.maxCaption > 0);
  if (!langs.length || !plats.length) return boardReview("Linguist", variant, [c("none", true, "warn", "English only")]);
  let modelRan = false; const text = (l: LangId, pl: (typeof plats)[number]) => dayCaption(d, p, l, pl), fixed = (l: LangId, pl: (typeof plats)[number]) => dayCaption({ ...d, copy: undefined }, p, l, { ...pl, maxHashtags: 0 });      // a model reads the fixed sentences (its verdict is remembered); the copywriter's own ones were read when they were written
  for (const l of langs) {
    const name = LANGS.find((x) => x.id === l)?.name ?? l, lead = [...plats].sort((a, b) => Number(a.id === "tiktok") - Number(b.id === "tiktok") || b.maxCaption - a.maxCaption)[0];
    const key = `${l}|${lead.id}|${fixed(l, lead)}`;
    let r = cache.get(key);
    if (!r) { r = await (o.review ?? reviewCaption)(fixed(l, lead), l, fixed("en", lead), lead, s); cache.set(key, r); }
    if (r.llm) modelRan = true;
    const hard = r.checks.filter((x) => !x.ok && (x.id.startsWith("claims") || x.id === "numbers" || x.id.startsWith("protected")));
    out.push(c(`${l}:hard`, !hard.length, "fail", `${name} caption: ${hard.map((x) => x.detail).join("; ")}`));
    const soft = r.checks.filter((x) => !x.ok && !hard.includes(x));
    out.push(c(`${l}:rules`, !soft.length, "warn", `${name} caption: ${soft.map((x) => x.detail).join("; ")}`));
    if (r.llm) {
      const low = Math.min(r.llm.adequacy, r.llm.fluency), better = r.finalText !== fixed(l, lead);
      out.push(c(`${l}:meaning`, low >= 4 && !r.llm.issues.length, "warn", `${name} caption scored ${low}/5${r.llm.issues[0] ? `: "${r.llm.issues[0].quote.slice(0, 50)}" -> "${r.llm.issues[0].suggestion.slice(0, 60)}"` : ""}${better ? " (a corrected version is on the Content page)" : ""}`));
    }
    for (const pl of plats) {                     // every caption as it goes out: rules only
      const bad = ruleChecks(text(l, pl), l, pl, text("en", pl), s).filter((x) => !x.ok && (x.id.startsWith("claims") || x.id === "numbers" || x.id.startsWith("protected")));
      if (bad.length) out.push(c(`${l}:${pl.id}`, false, "fail", `${name} caption on ${pl.name}: ${bad.map((x) => x.detail).join("; ")}`));
    }
  }
  if (!modelRan) out.push(c("model", false, "warn", `Meaning and fluency of the ${langs.map((l) => LANGS.find((x) => x.id === l)?.name ?? l).join(", ")} captions were not checked by a language model (none set): have a native speaker look before posting`));
  return boardReview("Linguist", variant, out);
}

// ---------------------------------------------------------------- Visual check (a model that reads images)
export interface Look { watermark: boolean; foreignLogo: boolean; blurry: boolean; notes: string; rule?: number }
/** Goes up when the question changes. Files marked with another company's logo under an older question are looked at once more. */
export const LOOK_RULE = 2;
type F = NonNullable<Parameters<typeof askImages>[4]>["fetch"];
async function ask(ep: MediaEndpoint, task: string, system: string, images: Buffer[], text: string, f?: F): Promise<any> {
  const r = await askImages(task, withBrief("Content studio agent", system), images, text, { ep, fetch: f });
  if (!r.ok) throw new Error(r.error); return r.json;
}

const LOOK_SYSTEM = "You check footage before a charcoal exporter (brand KrakaCoal) uses it in social media posts. Look at the picture and reply with JSON only: "
  + '{"watermark": true if any watermark or text is stamped over the picture (including faint diagonal text, an app mark such as CapCut or TikTok, or an old "Kraka Coal Indonesia" stamp), '
  + '"foreign_logo": true if a logo or brand name of another company is readable on the product or its packaging (boxes, bags, labels), or stands out as if it were the seller; the signs of a shipping line, container maker, truck or forklift on a container or vehicle are normal in a loading photo and do not count, "blurry": true if the main subject is out of focus or smeared, '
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
    const a = lib.find((x) => x.id === id); if (!a || (a.vision && (a.vision.rule === LOOK_RULE || !a.vision.foreignLogo))) continue;
    try {
      const j = await ask(ep, "content.look.asset", LOOK_SYSTEM, [await (o.frame ?? smallJpeg)(a)], a.kind === "video" ? "A frame from the middle of a clip." : "A photo.", o.fetch);
      out.push({ id, model: ep.model, look: { watermark: !!j.watermark, foreignLogo: !!j.foreign_logo, blurry: !!j.blurry, notes: String(j.notes ?? "").slice(0, 200), rule: LOOK_RULE } });
    } catch { /* one failed look is not a verdict; it is tried again on the next version */ }
  }
  return out;
}

/** A frame of a finished video, or a finished picture, small enough to send. */
const opened = async (file: string, sec: number): Promise<Buffer> => (/\.(jpe?g|png|webp)$/i.test(file) ? (await import("sharp")).default(fs.readFileSync(mediaPath(file))).resize({ width: 540, withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer() : frameAt(mediaPath(file), sec, 540));

export interface FrameLook { ok: boolean; issues: string[]; fix?: "text" | "photo"; stop?: PlatformId[]; swap?: { id: string; why: string; platforms: PlatformId[] }[] }      // stop: posts that must not go out unseen; swap: pictures that do not show what their words say
const FRAME_SYSTEM = "You are the creative director of a charcoal exporter (brand KrakaCoal) and the last person to look before the owner. You see frames of short videos and pictures made from the owner's own photos, in their order, each with the words that stand on it. "
  + "First question for every frame: does the picture show what its words say? Words about burning, burn time or heat need glowing or burning charcoal. Words about ash need ash or glowing charcoal. Words about a lab, a test or a report need a test, a measuring device, a document, or at least the charcoal itself close up; boxes or a container are wrong there. Words about one container, the minimum order or the port need a container, a truck or stacked boxes. Words about how it is made need production or the raw material. An empty room or wall is wrong everywhere. If a picture shows something else, report it with \"fix\": \"photo\" and \"stop\": true. "
  + "Judge them the way an importer scrolling on a phone would: does this look like a serious company, or like a cheap or computer-made advert? Report a problem only when it is clearly there: text cut off, too small or hard to read; text over the main thing the picture shows or over the brand mark; "
  + "a photo cut so that you cannot tell what it shows; a blurry, stretched or wrongly coloured photo (glowing charcoal must be orange to red, not pink); a photo that does not fit the words; black or empty areas; two frames that look the same. "
  + 'The house style is not a problem: words on a dark shade over the calm part of a full picture, a picture that melts softly into a dark or light ground, the dark foot of a tall video or story (the app puts its buttons there), one picture melting into the next, a plain panel beside the photo. Reply with JSON only: {"issues": [{"frame": number starting at 1, "problem": "one short sentence", "fix": "text" or "photo", "stop": true or false}]}; an empty list when you would post it as it is. "stop" is true only when posting it would embarrass the company: words cut off or unreadable, a wrong or misspelled word, another company\'s name as if it were ours, a photo that contradicts the words, a broken, black or empty picture. A matter of taste is false.';
/** Frames of the final cut, each with its words: every worded shot of the lead video (up to 5), the opening of other videos that open differently, and up to 4 pictures. */
export async function lookAtFinal(rs: Render[], o: { ep?: MediaEndpoint | null; fetch?: F; grab?: (file: string, sec: number) => Promise<Buffer> } = {}): Promise<FrameLook | { skipped: string }> {
  const ep = o.ep === undefined ? mediaEndpoint("vision") : o.ep; if (!ep) return { skipped: "no image model set (AI_MODEL_VISION in webapp/.env)" };
  const grab = o.grab ?? opened, frames: Buffer[] = [], what: { say: string; of: PlatformId[]; id?: string; words: string }[] = [], vids = rs.filter((r) => r.kind === "video" && r.file), vid = vids[0], imgs = rs.filter((r) => r.kind === "image" && r.file).slice(0, 4);
  const add = async (r: Render, i: number, t: number, of: PlatformId[]) => { const s = r.plan.slots[i], words = [...s.text, ...(s.facts ?? []).map((f) => f.join(" "))].filter(Boolean).join(" / "); frames.push(await grab(r.file, t)); what.push({ say: r.kind === "video" ? `${platformById(r.platform).name}, ${i ? `shot ${i + 1}` : "opening"}` : platformById(r.platform).name, of, id: s.assetId, words }); };
  try {
    if (vid) { let t = 0; for (const [i, s] of vid.plan.slots.entries()) { if (s.text.length && s.role !== "end" && frames.length < 5) await add(vid, i, t + s.dur / 2, vids.filter((r) => r.plan.slots.some((x) => x.assetId === s.assetId && x.text[0] === s.text[0])).map((r) => r.platform)); t += s.dur; } }
    const opens = new Set([vid?.plan.slots[0]?.assetId]); for (const r of vids.slice(1)) { const id = r.plan.slots[0]?.assetId; if (!id || opens.has(id) || opens.size > 3) continue; opens.add(id); await add(r, 0, r.plan.slots[0].dur / 2, vids.filter((x) => x.plan.slots[0]?.assetId === id).map((x) => x.platform)); }
    for (const img of imgs) await add(img, 0, 0, [img.platform]);
  } catch (e) { return { skipped: `the finished files could not be opened (${(e as Error).message.slice(0, 80)})` }; }      // a check that cannot look must not throw away the finished posts
  if (!frames.length) return { ok: true, issues: [] };
  try {
    const j = await ask(ep, "content.look.final", FRAME_SYSTEM, frames, `Frames in order:\n${what.map((w, i) => `${i + 1}. ${w.say}. Words: "${w.words}"`).join("\n")}`, o.fetch);
    const list = (Array.isArray(j.issues) ? j.issues : []).slice(0, 8) as { frame?: number; problem?: string; fix?: string; stop?: unknown }[], at = (x: { frame?: number }) => what[(x.frame ?? 1) - 1], say = (x: { problem?: string }) => String(x.problem ?? "").slice(0, 160), all = [...new Set(what.flatMap((w) => w.of))];
    const swap = list.filter((x) => x.fix === "photo" && x.stop === true && at(x)?.id).map((x) => ({ id: at(x)!.id!, why: `"${at(x)!.words.split(" / ")[0]}": ${say(x)}`, platforms: at(x)!.of })), rest = list.filter((x) => !(x.fix === "photo" && x.stop === true && at(x)?.id));
    const issues = rest.map((x) => `${at(x)?.say ?? "a frame"}: ${say(x)}`), stop = [...new Set(rest.filter((x) => x.stop !== false).flatMap((x) => at(x)?.of ?? all))];      // without a clear "no" it counts
    return { ok: !issues.length, issues, ...(swap.length ? { swap } : {}), ...(stop.length ? { stop } : {}), fix: rest.some((x) => x.fix === "photo") ? "photo" : issues.length ? "text" : undefined };
  } catch (e) { return { skipped: `the image model failed (${(e as Error).message.slice(0, 80)})` }; }
}

export function visualReview(rs: Render[], variant: "A" | "B", lib: ContentAsset[], skipped: string | null, final?: FrameLook | { skipped: string }): Review {
  if (skipped) return boardReview("Visual check", variant, [c("skipped", false, "warn", `Visual check skipped: ${skipped}. Look at the preview yourself.`)]);
  const out: Check[] = [];
  for (const id of assetsIn(rs)) {
    const a = lib.find((x) => x.id === id); if (!a?.vision) { out.push(c(`${id}:unseen`, false, "warn", `${id} was not looked at (the model failed); look at it yourself`)); continue; }
    out.push(c(`${id}:blur`, !a.vision.blurry, "warn", `${id} looks blurry: ${a.vision.notes}`));
  }
  if (final && "swap" in final) for (const x of final.swap ?? []) out.push({ ...c(`${x.id}:match`, false, "fail", `The picture does not show its words. ${x.why}`), platforms: x.platforms });
  if (final && "skipped" in final) out.push(c("final", false, "warn", `Final frames not checked: ${final.skipped}`));
  else if (final) out.push({ ...c(final.ok ? "final" : `final:${final.fix ?? "text"}`, final.ok, final.stop?.length ? "fail" : "warn" /* a matter of taste */, `Final frames: ${final.issues.join("; ")}`), ...(final.ok ? {} : { platforms: final.stop ?? [] }) });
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
    const hit = r.plan.slots.filter((s) => s.role !== "card").some((s) => { const L = layout(r.plan, s, { logo: { uri: "", ratio: 1, own: false } }); return !!L.logo && L.boxes.some((b) => b.x < L.logo!.x + L.logo!.w && b.x + b.w > L.logo!.x && b.y < L.logo!.y + L.logo!.h && b.y + b.h > L.logo!.y); });
    out.push(c(`${r.platform}:logospace`, !hit, "warn", `${platformById(r.platform).name}: text runs into the brand mark`));
  }
  return boardReview("Brand", variant, out);
}
