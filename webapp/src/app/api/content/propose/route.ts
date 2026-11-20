import { NextResponse } from "next/server";
import { load, save, propose, audit } from "@/lib/store";
import { PLATFORMS, LANGS, caption, captionCheck, type LangId, type PlatformId } from "@/lib/agents/content";
import { reviewCaption } from "@/lib/agents/linguist";
import { lineProducts } from "@/lib/content/lines";

export const dynamic = "force-dynamic";

/** The pack is regenerated here from the verified-claim templates (the browser's text is never trusted), checked, and filed as a proposal for the owner. */
export async function POST(req: Request) {
  const { productId, langs, platforms } = (await req.json().catch(() => ({}))) as { productId?: string; langs?: LangId[]; platforms?: PlatformId[] };
  const s = load();
  const p = s.products.find((x) => x.id === productId) ?? lineProducts(s.products).find((x) => x.id === productId);       // a product line (line-coconut, ...) or a single grade
  const L = (langs ?? []).filter((l) => LANGS.some((x) => x.id === l)); const PL = PLATFORMS.filter((x) => (platforms ?? []).includes(x.id));
  if (!p || !L.length || !PL.length) return NextResponse.json({ error: "choose a product, at least one language and one platform" }, { status: 400 });
  const flags = new Set<string>(); const lines: string[] = []; const review: string[] = []; let human = 0, fix = 0, scoreSum = 0, n = 0, llmUsed = false;
  for (const pl of PL) for (const l of L) {
    const text = caption(p, l, pl); const chk = captionCheck(text, s.settings); chk.flags.forEach((f) => flags.add(f));
    const rep = await reviewCaption(text, l, caption(p, "en", pl), pl, s.settings);          // linguist supervisor: rules always, reviewer model if configured
    llmUsed ||= Boolean(rep.llm); scoreSum += rep.score; n++;
    if (rep.status === "needs_human") human++; else if (rep.status === "fix") fix++;
    if (rep.status !== "pass") review.push(`[${pl.name} / ${l}] ${rep.status}: ${rep.checks.filter((c) => !c.ok).map((c) => `${c.id} (${c.detail})`).join("; ") || "reviewer score below bar"}`);
    lines.push(`[${pl.name} / ${l}] ${rep.finalText.replace(/\n+/g, " | ")}  (review ${rep.score}/5, ${rep.status})`);
  }
  audit(s, "Linguist agent", "ai.review", `${n} captions: ${n - human - fix} pass, ${fix} fix, ${human} need a human; ${llmUsed ? "reviewer model used" : "rule checks only"}`);
  const prop = propose(s, { agent: "Content studio agent", title: `Publish content pack: ${p.name} (${PL.length} platforms, ${L.length} languages)`, summary: (flags.size ? `Claims check FLAGGED: ${[...flags].join(", ")}. ` : "Claims check passed. ") + `Linguist review (${llmUsed ? "reviewer model + rules" : "rules only; meaning not verified"}): avg ${(scoreSum / Math.max(1, n)).toFixed(1)}/5, ${human} caption(s) need a human check, ${fix} need a fix.`, detail: (review.length ? "REVIEW FINDINGS\n" + review.join("\n") + "\n\n" : "") + lines.join("\n"), action: { type: "publish_content", data: { productId, langs: L, platforms: PL.map((x) => x.id) } }, level: 2 });
  save(s);
  return NextResponse.json({ proposalId: prop.id });
}
