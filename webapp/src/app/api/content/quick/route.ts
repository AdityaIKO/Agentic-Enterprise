import path from "node:path";
import { NextResponse } from "next/server";
import { load } from "@/lib/store";
import { PLATFORMS, LANGS, POSTED, platformById, type LangId, type PlatformId } from "@/lib/agents/content";
import { isLine, lineProduct } from "@/lib/content/lines";
import { angleById, contentSettings, DEFAULT_PARAMS } from "@/lib/content/plan";
import { planEdit } from "@/lib/content/edit";
import { renderPlan, logoFile } from "@/lib/content/render";
import { complianceReview, dayCaption, editorReview, postCaption } from "@/lib/content/review";
import { dirs } from "@/lib/content/media";
import { localDate } from "@/lib/content/day";
import { whyNotUsable } from "@/lib/content/pick";
import type { AngleId, ContentDay } from "@/lib/content/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Pictures on request, from the same photos, words, layouts and checks as the daily content. Nothing is posted and nothing enters the plan. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { line?: string; angle?: string; lang?: string; platforms?: unknown; assetId?: string; layout?: string; words?: number; photo?: number };
  const angle = angleById(String(b.angle)), lang = LANGS.find((l) => l.id === b.lang)?.id as LangId | undefined, plats = (Array.isArray(b.platforms) ? b.platforms : []).filter((x): x is PlatformId => PLATFORMS.some((p) => p.id === x && p.kind === "image")).slice(0, 8);
  if (!isLine(b.line) || !angle || !lang || !plats.length) return NextResponse.json({ error: "Choose a product, an idea, a language and at least one place to post" }, { status: 400 });
  const s = load(), lib = s.contentAssets ?? [], own = b.assetId ? lib.find((a) => a.id === b.assetId) : undefined, no = own && whyNotUsable(own); if (no) return NextResponse.json({ error: `This photo cannot be used: ${no}` }, { status: 400 });
  const n = (x: unknown) => Math.max(0, Math.min(50, Math.round(Number(x) || 0))), date = localDate(), params = { ...DEFAULT_PARAMS, ...(contentSettings(s).style?.params ?? {}), words: n(b.words), hookSkip: n(b.photo) };
  const day = { line: b.line, angle: angle.id as AngleId, screenLang: lang, langs: [lang], seconds: 15, params, date, platforms: [], ...(own ? { footage: { ids: [own.id], mode: "only" as const, by: "owner", at: "" } } : {}) }, prod = lineProduct(b.line, s.products), logo = logoFile(contentSettings(s).logo);
  const out = path.join(dirs.renders, "quick", `${b.line}-${angle.id}-${lang}-${Date.now().toString(36)}`);
  const renders = await Promise.all(plats.map(async (p) => { const plan = planEdit(day, prod, p, "A", lib); if (own) plan.slots[0].assetId = own.id; if (["panel", "paper", "photo"].includes(String(b.layout))) plan.slots[0].layout = b.layout as "panel"; return renderPlan(plan, lib, out, { logo }); }));
  const notes = [...editorReview(renders, "A", lib).notes, ...complianceReview(renders, "A", day as unknown as ContentDay, prod, s.settings).notes];
  return NextResponse.json({ notes, pictures: renders.map((r) => ({ platform: r.platform, name: platformById(r.platform).name, w: r.plan.w, h: r.plan.h, file: r.file, error: r.error, assetId: r.plan.slots[0].assetId, caption: POSTED.includes(lang) ? postCaption(day, prod, platformById(r.platform)) : dayCaption(day, prod, lang, platformById(r.platform)) })) });
}
