/** The content team's reviews, pure: Editor, Asset manager, Marketing and Compliance each run a fixed checklist on a version; the Supervisor picks
 *  the best version and asks for revisions when a problem can be fixed by re-editing. These are checklists, not opinions from a language model;
 *  the Linguist, Brand and Visual check experts are in board.ts. */
import type { Settings } from "../types";
import { platformById, caption, captionCheck, type LangId, type Platform } from "../agents/content";
import { daysSinceUse } from "./assets";
import { STYLE } from "./edit";
import { overlaySvg, endCardSvg, cardSvg } from "./overlay";
import type { Check, ContentAsset, ContentDay, EditParams, EditPlan, Render, Review, Role, Version } from "./types";
import type { Product } from "../types";

const PRICE = /(usd|us\$|\$|€|idr|rp\.?)\s?\d|\d[\d.,]*\s?(usd|\$|€|idr)\b|\bper (ton|tonne|kg)\b/i;
const c = (id: string, ok: boolean, level: Check["level"], note: string): Check => ({ id, ok, level, note });
const score = (checks: Check[]) => Math.max(0, +(5 - checks.filter((x) => !x.ok && x.level === "fail").length * 2 - checks.filter((x) => !x.ok && x.level === "warn").length * 0.5).toFixed(1));
const review = (role: Role, variant: "A" | "B", checks: Check[]): Review => ({ role, variant, checks, score: score(checks), pass: !checks.some((x) => !x.ok && x.level === "fail"), notes: checks.filter((x) => !x.ok).map((x) => x.note) });
const inside = (p: Platform, b: { y: number; h: number }) => b.y >= p.safeTop - 2 && b.y + b.h <= p.h - p.safeBottom + 2;
const texts = (r: Render) => r.plan.slots.flatMap((s) => s.text);

export function editorReview(rs: Render[], variant: "A" | "B", library: ContentAsset[]): Review {
  const out: Check[] = [];
  for (const r of rs) {
    const p = platformById(r.platform), tag = p.name;
    if (r.error) { out.push(c(`${r.platform}:render`, false, "fail", `${tag}: render failed (${r.error.slice(0, 120)})`)); continue; }
    const m = r.measured; out.push(c(`${r.platform}:size`, !!m && m.w === p.w && m.h === p.h, "fail", `${tag}: size ${m?.w}x${m?.h}, should be ${p.w}x${p.h}`));
    const boxes = r.plan.slots.flatMap((s) => (s.role === "end" ? endCardSvg(r.plan, s).boxes : s.role === "card" ? cardSvg(r.plan, s).boxes : s.text.length ? overlaySvg(r.plan, r.kind === "image" ? { ...s, role: "hook", text: [s.text[0]] } : s).boxes : []));
    if (r.kind === "image") boxes.push(...overlaySvg(r.plan, { ...r.plan.slots[0], role: "body", text: r.plan.slots[0].text.slice(1) }).boxes);
    out.push(c(`${r.platform}:safe`, boxes.every((b) => inside(p, b)), "fail", `${tag}: text reaches into the area covered by the app's buttons or bars`));
    out.push(c(`${r.platform}:lines`, boxes.every((b) => b.lines <= (b.maxLines ?? STYLE.maxLines)), "fail", `${tag}: more than ${STYLE.maxLines} lines of text on footage, or ${STYLE.cardLines} on a text scene`));
    out.push(c(`${r.platform}:words`, boxes.every((b) => b.words <= STYLE.maxWords), "warn", `${tag}: more than ${STYLE.maxWords} words on screen at once`));
    if (r.kind === "image") { out.push(c(`${r.platform}:photo`, !!r.plan.slots[0].assetId, "warn", `${tag}: no photo for this line yet, plain background used`)); continue; }
    const shots = r.plan.slots.filter((s) => s.role !== "end" && s.role !== "card"), maxShot = p.w > p.h ? STYLE.maxShotLandscape : STYLE.maxShotVertical;
    out.push(c(`${r.platform}:length`, !!m?.duration && m.duration >= (p.secMin ?? 0) - 0.2 && m.duration <= (p.secMax ?? 999) + 0.2, "fail", `${tag}: ${m?.duration?.toFixed(1)} s, the platform takes ${p.secMin}-${p.secMax} s`));
    out.push(c(`${r.platform}:hook`, !!shots[0]?.assetId && shots[0].dur <= STYLE.hookSec + 0.01, "fail", `${tag}: no footage for the opening 2 seconds`));
    out.push(c(`${r.platform}:end`, r.plan.slots.at(-1)?.role === "end" && (r.plan.slots.at(-1)?.dur ?? 0) >= 2, "fail", `${tag}: end card with the call to action is missing`));
    out.push(c(`${r.platform}:pace`, shots.every((s) => s.dur <= maxShot + 0.01), "warn", `${tag}: a shot is longer than ${maxShot} s`));
    out.push(c(`${r.platform}:short`, shots.every((s) => s.dur >= STYLE.minShot - 0.01), "warn", `${tag}: a shot is shorter than ${STYLE.minShot} s`));
    out.push(c(`${r.platform}:repeat`, shots.every((s, i) => i === 0 || s.assetId !== shots[i - 1].assetId), "warn", `${tag}: the same clip appears twice in a row (more footage would fix it)`));
    out.push(c(`${r.platform}:hold`, r.plan.slots.every((s) => !s.text.length || s.dur >= STYLE.minTextHold), "warn", `${tag}: text shown for less than ${STYLE.minTextHold} s`));
    if (!r.plan.musicId) out.push(c(`${r.platform}:loud`, false, "warn", `${tag}: silent, no music track in the library yet (send an MP3 or M4A to the bot)`));
    else out.push(c(`${r.platform}:loud`, m?.loudness === undefined || (m.loudness >= -16 && m.loudness <= -12), "warn", `${tag}: loudness ${m?.loudness} LUFS, target ${STYLE.lufs}`));
    out.push(c(`${r.platform}:black`, (m?.blackSec ?? 0) <= 0.4, "warn", `${tag}: ${m?.blackSec} s of black picture`));
    const crop = shots.filter((s) => { const a = library.find((x) => x.id === s.assetId); return a?.w && a.h && p.h > p.w && a.w > a.h && !framed(r.plan, a); }).length;
    out.push(c(`${r.platform}:crop`, crop === 0, "warn", `${tag}: ${crop} landscape clip(s) cropped to the middle for a vertical video; film vertical for reels`));
  }
  return review("Editor", variant, out);
}

/** True when the renderer shows this footage whole on a blurred copy instead of cropping it (see render.ts). */
export const framed = (plan: Pick<EditPlan, "w" | "h" | "params">, a: Pick<ContentAsset, "w" | "h">) =>
  plan.params.frame === "framed" || (plan.params.frame !== "fill" && !!a.w && !!a.h && (a.w / a.h) / (plan.w / plan.h) > 1.4);

export function assetReview(rs: Render[], variant: "A" | "B", library: ContentAsset[], today: string): Review {
  const out: Check[] = [], ids = (r: Render) => r.plan.slots.map((s) => s.assetId).filter((x): x is string => !!x).concat(r.plan.musicId ? [r.plan.musicId] : []);
  for (const r of rs) {
    const tag = platformById(r.platform).name, used = [...new Set(ids(r))].map((id) => library.find((a) => a.id === id));
    out.push(c(`${r.platform}:exists`, used.every((a) => !!a && !a.archived), "fail", `${tag}: uses an asset that is missing or archived`));
    out.push(c(`${r.platform}:rights`, used.every((a) => !a || a.rights), "fail", `${tag}: uses an asset whose rights are not confirmed`));
    const weak = used.filter((a) => a && a.quality.level === "warn"); out.push(c(`${r.platform}:quality`, !weak.length, "warn", `${tag}: uses ${weak.map((a) => `${a!.original} (${a!.quality.flags.join(", ")})`).join("; ")}`));
    const recent = used.filter((a) => a && a.kind !== "music" && daysSinceUse(a, r.platform, today) < 14); out.push(c(`${r.platform}:fresh`, !recent.length, "warn", `${tag}: ${recent.length} asset(s) already posted on this platform in the last 14 days`));
    if (r.kind === "video") { const n = new Set(r.plan.slots.map((s) => s.assetId).filter(Boolean)).size; out.push(c(`${r.platform}:variety`, n >= 3, "warn", `${tag}: only ${n} different clip(s) or photo(s); 3 or more looks better`)); }
    const test = used.filter((a) => a?.source === "test"); out.push(c(`${r.platform}:real`, !test.length, "warn", `${tag}: made from TEST footage, not your real footage`));
  }
  return review("Asset manager", variant, out);
}

export function marketingReview(rs: Render[], variant: "A" | "B", day: ContentDay, product: Product, lineLangs: LangId[]): Review {
  const out: Check[] = [];
  out.push(c("platforms", day.platforms.length > 0, "fail", "No platforms chosen for today"));
  out.push(c("langs", lineLangs.every((l) => day.langs.includes(l)), "warn", `Captions do not cover all markets for this line (${lineLangs.join(", ")})`));
  for (const r of rs) {
    const p = platformById(r.platform), tag = p.name;
    for (const l of day.langs) { const t = caption(product, l, p); out.push(c(`${r.platform}:${l}:caption`, p.maxCaption === 0 || (t.length <= p.maxCaption && (t.match(/#/g) ?? []).length <= p.maxHashtags), "fail", `${tag} (${l}): caption too long or too many hashtags`)); }
    const cta = r.kind === "video" ? r.plan.slots.at(-1)?.role === "end" : p.maxCaption > 0 || texts(r).some((x) => /krakacoal\.com/.test(x));
    out.push(c(`${r.platform}:cta`, cta, "fail", `${tag}: no call to action`));
    out.push(c(`${r.platform}:hooktext`, !!r.plan.slots[0]?.text.length, "warn", `${tag}: opening has no words`));
    if (r.kind === "video" && r.measured?.duration) out.push(c(`${r.platform}:runtime`, r.measured.duration >= Math.min(day.seconds, p.secMax ?? 60) * 0.7, "warn", `${tag}: ${r.measured.duration.toFixed(0)} s, shorter than planned (${day.seconds} s): more footage would fill it`));
  }
  return review("Marketing", variant, out);
}

export function complianceReview(rs: Render[], variant: "A" | "B", day: ContentDay, product: Product, s: Pick<Settings, "verifiedClaims" | "maxDiscountPct" | "minMarkupPct" | "bagKg" | "largeOrderContainers40ft" | "idrPerUsd" | "priorityMarkets">): Review {
  const out: Check[] = [], all = [...new Set(rs.flatMap(texts))], caps = rs.flatMap((r) => day.langs.map((l) => caption(product, l, platformById(r.platform)))).filter(Boolean);
  const claims = [...all, ...caps].map((t) => captionCheck(t, s as Settings)).filter((x) => !x.ok);
  out.push(c("claims", !claims.length, "fail", `Claims check: ${[...new Set(claims.flatMap((x) => x.flags))].join(", ")}`));
  const priced = [...all, ...caps].filter((t) => PRICE.test(t)); out.push(c("prices", !priced.length, "fail", `A price appears: "${priced[0]?.slice(0, 60)}"`));
  return review("Compliance", variant, out);
}

/** Total score of a version and whether nothing failed. */
export const versionScore = (reviews: Review[]) => ({ score: +reviews.reduce((s, r) => s + r.score, 0).toFixed(1), pass: reviews.every((r) => r.pass) });

/** Turns what the board found into edit settings for another cut. Only problems an edit can fix: footage problems need new footage. */
export function fixesFor(v: Version, library: ContentAsset[], params: EditParams, keep: string[] = []): { revise: Partial<EditParams>; what: string[] } {
  const bad = v.reviews.flatMap((r) => r.checks.filter((x) => !x.ok).map((x) => ({ ...x, role: r.role }))), has = (f: (x: (typeof bad)[number]) => boolean) => bad.some(f);
  const revise: Partial<EditParams> = {}, what: string[] = [];
  // footage the owner chose is never swapped out by the board (keep); the owner hears about it instead
  const used = new Set(v.renders.flatMap((r) => r.plan.slots.map((s) => s.assetId)).filter((x): x is string => !!x && !keep.includes(x)));
  const avoid = new Set(params.avoid ?? []);
  if (has((x) => x.role === "Asset manager" && x.id.endsWith(":quality"))) for (const id of used) if (library.find((a) => a.id === id)?.quality.level === "warn") avoid.add(id);
  for (const x of bad) { const id = x.id.split(":")[0]; if (used.has(id) && ((x.role === "Brand" && /:(watermark|logo)$/.test(x.id)) || (x.role === "Visual check" && x.id.endsWith(":blur")))) avoid.add(id); }
  if (avoid.size > (params.avoid?.length ?? 0)) { revise.avoid = [...avoid]; what.push("swap footage the board flagged"); }
  if (has((x) => x.id.endsWith(":length") && /s, the platform/.test(x.note)) && v.renders.some((r) => (r.measured?.duration ?? 0) > (platformById(r.platform).secMax ?? 999))) { revise.maxSlots = 6; what.push("shorter cut"); }
  if (has((x) => x.id.endsWith(":hook"))) { revise.hookSkip = (params.hookSkip ?? 0) + 1; what.push("another opening shot"); }
  if (has((x) => /:(lines|safe)$/.test(x.id) || (x.role === "Visual check" && x.id === "final") || (x.role === "Brand" && x.id.endsWith(":logospace"))) && (params.textScale ?? 1) > 0.8) { revise.textScale = Math.max(0.8, +((params.textScale ?? 1) * 0.9).toFixed(2)); what.push("smaller text"); }
  if (has((x) => x.id.endsWith(":hold")) && (params.cardSec ?? STYLE.cardSec) < STYLE.maxCardSec) { revise.cards = true; revise.cardSec = Math.min(STYLE.maxCardSec, +((params.cardSec ?? STYLE.cardSec) + 0.4).toFixed(1)); what.push("text held longer"); }
  if (has((x) => x.id.endsWith(":crop")) && params.frame !== "framed") { revise.frame = "framed"; what.push("landscape footage shown whole"); }
  return { revise, what };
}

/** Supervisor: picks the best version (passing first, then score) and, while revisions are allowed, asks the editor for another cut with
 *  the fixes the board's findings point to. It stops when nothing more can be fixed by editing. */
export function supervise(versions: Version[], o: { library: ContentAsset[]; params: EditParams; canRevise: boolean; keep?: string[] }): { chosen: Version; revise?: Partial<EditParams>; notes: string[]; review: Review } {
  const ranked = [...versions].sort((a, b) => Number(versionScore(b.reviews).pass) - Number(versionScore(a.reviews).pass) || b.score - a.score), best = ranked[0];
  const failed = best.reviews.flatMap((r) => r.checks.filter((x) => !x.ok)), notes: string[] = [], max = best.reviews.filter((r) => r.role !== "Supervisor").length * 5;
  const other = ranked[1];
  notes.push(other && other.variant === best.variant ? `Kept the ${best.round > other.round ? "revised" : "earlier"} cut of version ${best.variant} (score ${best.score} of ${max}, the other cut ${other.score}).`
    : `Picked version ${best.variant} (score ${best.score} of ${max}${other ? `, version ${other.variant}: ${other.score}` : ""}).`);
  let revise: Partial<EditParams> | undefined;
  if (o.canRevise && failed.length) {
    const f = fixesFor(best, o.library, o.params, o.keep);
    if (f.what.length) { revise = f.revise; notes.push(`Asked the editor for another cut: ${f.what.join(", ")}.`); }
  }
  const fails = failed.filter((x) => x.level === "fail"), warns = failed.filter((x) => x.level === "warn");
  if (!fails.length) notes.push(`All required checks pass${warns.length ? `; ${warns.length} note(s) for you` : ""}.`); else notes.push(`${fails.length} required check(s) still fail: ${fails.map((x) => x.note).join("; ")}`);
  const sup: Check[] = [c("pick", true, "warn", notes[0]), c("required", !fails.length, "fail", `${fails.length} required check(s) fail`)];
  return { chosen: best, revise, notes, review: review("Supervisor", best.variant, sup) };
}

/** One line per reviewer for the owner: who passed, who has notes, who blocks. */
export function boardLine(reviews: Review[]): string {
  return reviews.filter((r) => r.role !== "Supervisor").map((r) => {
    const f = r.checks.filter((x) => !x.ok && x.level === "fail").length, w = r.checks.filter((x) => !x.ok && x.level === "warn").length;
    const skipped = r.checks.some((x) => !x.ok && /skipped|not checked by a language model/.test(x.note));
    return `${r.role} ${f ? `must fix ${f}` : skipped ? "skipped" : w ? `ok, ${w} note${w > 1 ? "s" : ""}` : "ok"}`;
  }).join(" · ");
}
