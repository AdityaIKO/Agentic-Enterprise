/** Blog writer (Content studio): once a week it picks a topic buyers actually ask about, drafts an English article with the writer model from the
 *  catalogue facts only, checks it (no prices, no unverified claims), and asks the owner. Only an approved draft is posted to krakacoal.com,
 *  where the site's own Translate & Publish puts it in every language. Without a model there is no article: rules alone cannot write one honestly. */
import sharp from "sharp";
import type { Store } from "../types";
import { aiJson, obj, str, type AiConfig, type Transport } from "../ai/gateway";
import { withBrief } from "../agents/briefs";
import { claimsCheck } from "../agents/marketing";
import { SPECS } from "../leads/playbook";
import { propose, audit, uid } from "../store";
import { mediaPath } from "../content/media";
import { siteData, type BlogDraft } from "./leads";
import type { site } from "./client";

export const EVERGREEN = [
  "How to check a shipment of coconut shisha charcoal when it arrives",
  "Hexagonal briquettes with a hole: why the shape matters on the grill",
  "Coconut shell charcoal or hardwood lump: which suits a restaurant",
  "What the ash number on a charcoal spec sheet tells you",
  "From inner box to container: how charcoal is packed for export",
  "Reading a charcoal lab report before you order",
  "Sawdust briquette grades AB, BC and CD explained",
  "Questions to ask a charcoal supplier before the first order",
  "Halaban, tamarind or mixed hardwood: choosing a lump charcoal",
  "Cube sizes for shisha charcoal and what each is for",
];
const words = (t: string) => new Set(t.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 3));
export const overlap = (a: string, b: string) => { const A = words(a), B = words(b); const i = [...A].filter((w) => B.has(w)).length; return i / Math.max(1, Math.min(A.size, B.size)); };

/** Topics not yet covered: buyers' own recent questions first, then the evergreen list; anything too close to an existing article or draft is skipped. */
export function topics(s: Store, existingTitles: string[], now = Date.now()): string[] {
  const since = new Date(now - 90 * 86400000).toISOString(), done = [...existingTitles, ...(siteData(s).drafts ?? []).map((d) => d.title)];
  const asked = s.inquiries.filter((i) => i.createdAt >= since).flatMap((i) => i.clarify?.questionsEn ?? []).filter((q) => q.length > 15 && q.length < 140);
  return [...new Set([...asked, ...EVERGREEN])].filter((t) => done.every((d) => overlap(t, d) < 0.5));
}

const PRICE = /(\$|usd|idr|\brp\b|eur|€|per (ton|tonne|kg)|\/\s?(ton|kg)\b|price|harga|fob|cif|cnf)/i;
export interface Written { title: string; slug: string; metaDescription: string; body: string }
/** Asks the writer model for one article. Returns null with the reason when there is no model or the answer breaks a rule. */
export async function writeArticle(s: Store, topic: string, o: { cfg?: AiConfig | null; transport?: Transport } = {}): Promise<{ ok: true; a: Written; flags: string[] } | { ok: false; why: string }> {
  const r = await aiJson<Written | null>("site.blog_draft", {
    system: withBrief("Content studio agent", [
      "You write one article for krakacoal.com, the website of an Indonesian charcoal exporter. Readers are importers, wholesalers and distributors.",
      "Plain, specific English. Short paragraphs. No dashes used as punctuation, no hype, no phrases that sound machine-written.",
      "State product facts ONLY from PRODUCT FACTS below. Never mention a price, a currency, freight, incoterms or a delivery date. Never name competitors.",
      "End with one short paragraph inviting the reader to request a quotation or samples through the website.",
      "Body: 600 to 900 words of simple HTML using only <h2>, <p>, <ul>, <li>, <strong>.",
      'Return JSON only: {"title": under 70 characters, "slug": lowercase words joined by hyphens, "metaDescription": under 155 characters, "body": the HTML}',
      "", "PRODUCT FACTS:", ...SPECS.map((x) => `- ${x}`),
    ].join("\n"), s),
    user: `Topic: ${topic}`,
    validate: obj<Written>({ title: str(90), slug: str(90), metaDescription: str(170), body: str(12000) }),
    fallback: null, role: "writer", cfg: o.cfg, transport: o.transport,
  });
  if (!r.value) return { ok: false, why: !r.usedModel && !r.error ? "No writing model is set up (AI_* in webapp/.env), so no article was drafted." : `The model's answer could not be used${r.error ? ` (${r.error})` : ""}.` };
  const a = { ...r.value, slug: r.value.slug.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 80) };
  for (const k of ["title", "metaDescription", "body"] as const) a[k] = a[k].replace(/\s*[—–]\s*/g, ", ");
  const text = `${a.title}\n${a.metaDescription}\n${a.body.replace(/<[^>]+>/g, " ")}`;
  if (PRICE.test(text)) return { ok: false, why: "The draft mentioned prices or trade terms, which an article must not; it was dropped." };
  if (/<(script|iframe|img|a)\b/i.test(a.body)) return { ok: false, why: "The draft used HTML that is not allowed; it was dropped." };
  if (a.body.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length < 300) return { ok: false, why: "The draft was too short; it was dropped." };
  return { ok: true, a, flags: claimsCheck(text, s.settings).flags };
}

/** Files the draft and the proposal for the owner. */
export function proposeDraft(s: Store, topic: string, w: { a: Written; flags: string[] }): BlogDraft {
  const d: BlogDraft = { id: uid("BLOG"), t: new Date().toISOString(), topic, ...w.a, flags: w.flags, status: "proposed" };
  const plain = w.a.body.replace(/<\/(p|h2|li)>/g, "\n").replace(/<[^>]+>/g, "").replace(/\n{3,}/g, "\n\n").trim();
  const p = propose(s, { agent: "Content studio agent", level: 2, title: `Blog article for krakacoal.com: ${w.a.title}`,
    summary: `${w.flags.length ? `Claims check FLAGGED: ${w.flags.join(", ")}. ` : "Claims check passed. "}Approving posts it on the website and translates it into every language with the site's Translate & Publish. Reject with a note to drop it.`,
    detail: `${w.a.title}\n${w.a.metaDescription}\nkrakacoal.com/blog/${w.a.slug}\n\n${plain}`, action: { type: "publish_content", data: { blogDraftId: d.id } } });
  d.proposalId = p.id; (siteData(s).drafts ??= []).push(d); siteData(s).drafts = siteData(s).drafts!.slice(-50);
  audit(s, "Content studio agent", "site.blog_draft", `${d.id}: ${d.title}`);
  return d;
}

/** A cover from the library: the newest good photo the owner has the rights to, as a 1600 px JPEG. */
export async function coverFor(s: Store): Promise<{ dataUrl: string; name: string } | null> {
  const a = [...(s.contentAssets ?? [])].reverse().find((x) => x.kind === "image" && x.rights && !x.archived && x.quality.level !== "bad");
  if (!a) return null;
  const buf = await sharp(mediaPath(a.file)).rotate().resize(1600, 900, { fit: "cover", position: sharp.strategy.attention }).jpeg({ quality: 86 }).toBuffer();
  return { dataUrl: `data:image/jpeg;base64,${buf.toString("base64")}`, name: `${a.id}.jpg` };
}

/** Posts an approved draft: cover, the English article, then the site's own translation and publishing. */
export async function postDraft(api: ReturnType<typeof site>, siteUrl: string, d: BlogDraft, cover: { dataUrl: string; name: string } | null): Promise<{ url: string; articleId: string }> {
  const images = cover ? [await api.upload(cover.dataUrl, cover.name)] : [];
  const existing = await api.articles(); let slug = d.slug; for (let n = 2; existing.some((x) => x.slug === slug); n++) slug = `${d.slug}-${n}`;
  const { id } = await api.createArticle({ slug, featuredImages: images, en: { title: d.title, body: d.body, metaDescription: d.metaDescription, status: "draft" } });
  await api.translate(id, "publishAll");
  return { url: `${siteUrl}/blog/${slug}`, articleId: id };
}
