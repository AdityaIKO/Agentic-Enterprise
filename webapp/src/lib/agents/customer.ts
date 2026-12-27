/** Customer memory agent. Keeps one structured, readable profile per buyer, updated from events (inquiry received, quote proposed, proposal decided, order created).
 *  What it records: who the buyer is (masked), languages, products and grades they ask about, volumes, destinations, terms, price expectations, stage,
 *  buyer-level intent (hot / warm / cold with the reasons, rule-based so it can be explained), a timeline, and flags. It can be exported to CSV and one Markdown file per buyer.
 *  Intent is a transparent score, not a model's guess: every point has a stated reason. Personal data is minimal: phone numbers are shown masked (the full number is sealed, see contacts.ts) and nothing here is sent anywhere. */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type { BuyerProfile, Inquiry, Store } from "../types";
import { aiJson, obj, str } from "../ai/gateway";
import { phoneBuyerId } from "../contacts";
import { withBrief } from "./briefs";

const H = (t: string) => crypto.createHash("sha1").update(t).digest("hex").slice(0, 8);
const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").replace(/\s+/g, " ").trim();
export function buyerKey(inq: Pick<Inquiry, "raw" | "parsed" | "source">): { id: string; name: string } {
  if (inq.source?.phoneHash) return { id: phoneBuyerId(inq.source.phoneHash), name: inq.parsed.buyerName ?? "Unidentified buyer" };   // a known number always means the same buyer
  const n = inq.parsed.buyerName ? norm(inq.parsed.buyerName) : "";
  if (n.length >= 3) return { id: `b-${H(n)}`, name: inq.parsed.buyerName! };
  if (inq.source?.from) return { id: `b-${H(inq.source.from)}`, name: `Buyer ${inq.source.from}` };
  return { id: `b-anon-${H(inq.raw.slice(0, 60))}`, name: "Unidentified buyer" };
}

/** The buyer an inquiry belongs to: the profile that lists it, also when the name was corrected later; else the one its name or number leads to. */
export const buyerOf = (s: Pick<Store, "buyers">, inq: Inquiry): BuyerProfile | undefined => Object.values(s.buyers ?? {}).find((b) => b.timeline.some((x) => x.type === "inquiry" && x.ref === inq.id)) ?? s.buyers?.[buyerKey(inq).id];

export function detectLanguages(text: string): string[] {
  const out = new Set<string>();
  if (/[؀-ۿ]/.test(text)) out.add("Arabic");
  if (/[가-힯]/.test(text)) out.add("Korean");
  if (/[぀-ヿ]/.test(text)) out.add("Japanese"); else if (/[一-鿿]/.test(text)) out.add("Chinese/Japanese");
  if (/[Ѐ-ӿ]/.test(text)) out.add("Cyrillic");
  if (/[A-Za-z]/.test(text)) out.add("Latin script");
  return [...out];
}

const bump = (m: Record<string, number>, k: string | null | undefined) => { if (k) m[k] = (m[k] ?? 0) + 1; };
export const top = (m: Record<string, number>, n = 3) => Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${k} (${v})`);
const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

function blank(id: string, name: string, t: string): BuyerProfile {
  return { id, name, channels: [], languages: [], firstSeen: t, lastSeen: t, stage: "new", intent: { level: "cold", score: 0, reasons: [] },
    interests: { categories: {}, products: {}, qtyT: [], destinations: {}, incoterms: {}, packaging: {}, targetVsListPct: [] }, counts: { inquiries: 0, quotes: 0, orders: 0, won: 0, lost: 0 }, flags: [], trust: null, timeline: [] };
}
/** Every buyer gets a short readable code (B-001, B-002, ...) in order of first contact, so unnamed buyers can still be told apart in lists, notices and exports. */
export function buyers(s: Store) {
  const B = (s.buyers ??= {}); const all = Object.values(B);
  if (all.some((b) => !b.code)) {
    let n = Math.max(0, ...all.map((b) => parseInt((b.code ?? "").replace("B-", ""), 10) || 0));
    for (const b of all.filter((x) => !x.code).sort((a, c) => a.firstSeen.localeCompare(c.firstSeen))) { b.code = `B-${String(++n).padStart(3, "0")}`; if (b.name === "Unidentified buyer") b.name = `Buyer ${b.code}`; }
  }
  return B;
}
const note = (b: BuyerProfile, t: string, type: string, text: string, ref?: string) => { b.timeline.push({ t, type, ref, note: text }); if (b.timeline.length > 100) b.timeline.shift(); b.lastSeen = t; };

/** Buyer-level intent: a transparent score. >= 8 hot, 4 to 7 warm, below 4 cold. */
export function scoreIntent(b: BuyerProfile, inq?: Inquiry) {
  let sc = 0; const why: string[] = [];
  const add = (pts: number, r: string) => { sc += pts; why.push(`${pts > 0 ? "+" : ""}${pts} ${r}`); };
  if (b.counts.orders > 0) add(3, `has ordered before (${b.counts.orders})`);
  if (b.counts.inquiries > 1) add(2, `repeat inquiries (${b.counts.inquiries})`);
  const p = inq?.parsed;
  if (p) {
    if (p.qtyT !== null) add(2, `states a quantity (${p.qtyT} t)`);
    if (p.country) add(1, `states a destination (${p.destination ?? p.country})`);
    if (p.incoterm) add(1, `states incoterm ${p.incoterm}`);
    if (p.deadline) add(2, `has a shipment deadline (${p.deadline})`);
    if (p.targetPriceUsdT) add(1, "names a target price (negotiating)");
    if (p.productId) add(1, "names an exact grade");
    if (p.warnings.some((w) => w.startsWith("Below MOQ"))) add(-1, "below minimum order quantity");
    if (p.missing.length >= 4) add(-1, `many missing fields (${p.missing.length})`);
  }
  if (b.flags.length) add(-3, "flagged (possible injection or low trust)");
  const recent = Date.now() - 45 * 86400000;                              // what the buyer said in the conversation (lib/leads/conversation.ts), last 45 days
  for (const g of b.signals ?? []) if (Date.parse(g.t) >= recent) add(g.pts, `said: ${g.why}`);
  if (b.counts.lost > 0 && b.counts.won === 0) add(-1, "previous quote lost");
  return { score: sc, level: (sc >= 8 ? "hot" : sc >= 4 ? "warm" : "cold") as "hot" | "warm" | "cold", reasons: why };
}

/** Event handler: a new inquiry. Creates or updates the buyer and re-scores intent. */
export function onInquiry(s: Store, inq: Inquiry) {
  const { id, name } = buyerKey(inq); const B = buyers(s); const b = (B[id] ??= blank(id, name, inq.createdAt)); buyers(s);
  if ((b.name === "Unidentified buyer" || /^Buyer B-\d+$/.test(b.name)) && name !== "Unidentified buyer" && name !== b.name) b.name = name;
  b.counts.inquiries++; if (inq.source?.channel && !b.channels.includes(inq.source.channel)) b.channels.push(inq.source.channel);
  if (inq.source?.from) b.contact = inq.source.from;
  if (inq.source?.phoneHash && inq.source.phoneEnc && inq.source.from) b.phone = { masked: inq.source.from, hash: inq.source.phoneHash, enc: inq.source.phoneEnc };
  for (const l of detectLanguages(inq.raw)) if (!b.languages.includes(l)) b.languages.push(l);
  const p = inq.parsed; bump(b.interests.categories, p.category); bump(b.interests.products, p.productId); if (p.qtyT !== null) b.interests.qtyT.push(p.qtyT);
  bump(b.interests.destinations, p.destination ?? p.country); bump(b.interests.incoterms, p.incoterm); bump(b.interests.packaging, p.packaging);
  const prod = s.products.find((x) => x.id === p.productId);
  if (prod && p.targetPriceUsdT) b.interests.targetVsListPct.push(Math.round((p.targetPriceUsdT / prod.listPriceUsdT - 1) * 1000) / 10);
  if (inq.ai) { b.trust = inq.ai.trust; for (const f of inq.ai.flags) if (!b.flags.includes(f)) b.flags.push(f); }
  if (b.stage === "new") b.stage = "engaged";
  note(b, inq.createdAt, "inquiry", `${p.category ?? "?"}${p.productId ? " / " + p.productId : ""}, ${p.qtyT ?? "?"} t, ${p.destination ?? p.country ?? "destination ?"}${p.incoterm ? ", " + p.incoterm : ""}`, inq.id);
  const r = scoreIntent(b, inq); b.intent = { level: r.level, score: r.score, reasons: r.reasons };
  return b;
}

export function onQuote(s: Store, inquiryId: string, t: string) {
  const inq = s.inquiries.find((i) => i.id === inquiryId); if (!inq) return null;
  const b = buyerOf(s, inq); if (!b) return null;
  b.counts.quotes++; if (!["won", "repeat"].includes(b.stage)) b.stage = "quoted"; note(b, t, "quote", "quote reply proposed to the owner", inquiryId); return b;
}

export function onDecision(s: Store, args: { type: string; decision: "approved" | "rejected"; inquiryId?: string; buyerId?: string; orderId?: string; kind?: string }, t: string) {
  const inq = args.inquiryId ? s.inquiries.find((i) => i.id === args.inquiryId) : undefined;
  const b = (args.buyerId ? buyers(s)[args.buyerId] : undefined) ?? (inq ? buyerOf(s, inq) : undefined); if (!b) return null;   // a follow-up may have no inquiry: the buyer id is enough
  if (args.type === "follow_up") { (b.followups ??= []).push({ t: s.today, kind: args.kind ?? "follow_up", decision: args.decision, inquiryId: args.inquiryId }); note(b, t, "follow-up", `follow-up (${args.kind ?? ""}) ${args.decision} by the owner`, args.inquiryId); }
  if (args.type === "send_quote") note(b, t, "quote-decision", `owner ${args.decision} the quote reply`, args.inquiryId);
  if (args.type === "create_order") {
    if (args.decision === "approved") { b.counts.orders++; b.counts.won++; b.stage = b.counts.orders > 1 ? "repeat" : "won"; note(b, t, "order", `order created ${args.orderId ?? ""}`, args.orderId); }
    else note(b, t, "order-rejected", "owner rejected the order proposal; the buyer's stage is unchanged (a no to a proposal is not the buyer walking away)", args.inquiryId);
  }
  const r = scoreIntent(b); b.intent = { level: r.level, score: r.score, reasons: r.reasons }; return b;
}

/** Build profiles from existing orders and inquiries (first use, or after an import). */
export function rebuildBuyers(s: Store) {
  s.buyers = {};
  for (const o of s.orders) {
    const id = `b-${H(norm(o.buyer))}`; const b = (buyers(s)[id] ??= blank(id, o.buyer, s.today));
    b.counts.orders++; b.counts.won++; b.stage = b.counts.orders > 1 ? "repeat" : "won"; bump(b.interests.categories, o.category); bump(b.interests.products, o.productId); b.interests.qtyT.push(o.qtyT); bump(b.interests.destinations, o.destination); bump(b.interests.incoterms, o.incoterm);
    note(b, s.today, "order", `${o.id}: ${o.productId}, ${o.qtyT} t to ${o.destination}`, o.id);
    const r = scoreIntent(b); b.intent = { level: r.level, score: r.score, reasons: r.reasons };
  }
  for (const i of [...s.inquiries].reverse()) onInquiry(s, i);
  return s.buyers;
}
export const allBuyers = (s: Store) => Object.values(s.buyers && Object.keys(s.buyers).length ? s.buyers : rebuildBuyers(s)).sort((a, b) => b.intent.score - a.intent.score || b.lastSeen.localeCompare(a.lastSeen));

// ------------------------------------------------------------------ documentation: CSV, one Markdown file per buyer
export function summaryLines(b: BuyerProfile) {
  const i = b.interests; const tp = mean(i.targetVsListPct), q = mean(i.qtyT);
  return { productIntent: top(i.products).join(", ") || top(i.categories).join(", ") || "not stated", destinations: top(i.destinations).join(", ") || "not stated", terms: top(i.incoterms).join(", ") || "not stated",
    volume: q === null ? "not stated" : `${q.toFixed(1)} t average, last ${i.qtyT[i.qtyT.length - 1]} t`, price: tp === null ? "no target price seen" : `asks ${tp > 0 ? "+" : ""}${tp.toFixed(1)}% vs list on average (${tp < -3 ? "price-sensitive" : tp < 0 ? "mildly price-sensitive" : "at or above list"})` };
}
export function csv(s: Store) {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const head = ["id", "code", "name", "stage", "intent", "score", "product_intent", "volume", "destinations", "terms", "price_signal", "languages", "channels", "inquiries", "quotes", "orders", "trust", "flags", "first_seen", "last_seen"];
  return [head.join(","), ...allBuyers(s).map((b) => { const m = summaryLines(b); return [b.id, b.code ?? "", b.name, b.stage, b.intent.level, b.intent.score, m.productIntent, m.volume, m.destinations, m.terms, m.price, b.languages.join("; "), b.channels.join("; "), b.counts.inquiries, b.counts.quotes, b.counts.orders, b.trust ?? "", b.flags.join(" | "), b.firstSeen, b.lastSeen].map(esc).join(","); })].join("\n");
}
export function dossier(b: BuyerProfile, summary?: string) {
  const m = summaryLines(b);
  return [`# ${b.name}`, `Buyer id: ${b.code ? b.code + " / " : ""}${b.id}${b.contact ? `  |  contact: ${b.contact}` : ""}`, "", `**Stage:** ${b.stage}   **Intent:** ${b.intent.level} (score ${b.intent.score})   **Trust:** ${b.trust ?? "n/a"}`, "",
    ...(summary ? ["## Summary", summary, ""] : []), "## Buyer-level intent", ...b.intent.reasons.map((r) => `- ${r}`), "", "## Product intent", `- Products and grades asked about: ${m.productIntent}`, `- Typical volume: ${m.volume}`, `- Destinations: ${m.destinations}`, `- Terms: ${m.terms}`, `- Price expectation: ${m.price}`,
    `- Languages seen: ${b.languages.join(", ") || "n/a"}   Channels: ${b.channels.join(", ") || "n/a"}`, "", "## History", `Inquiries ${b.counts.inquiries}, quotes ${b.counts.quotes}, orders ${b.counts.orders}, lost ${b.counts.lost}`, "", ...(b.flags.length ? ["## Flags", ...b.flags.map((f) => `- ${f}`), ""] : []),
    "## Timeline", ...b.timeline.map((e) => `- ${e.t.slice(0, 16).replace("T", " ")}  ${e.type}: ${e.note}${e.ref ? ` [${e.ref}]` : ""}`), ""].join("\n");
}
/** Optional model-written summary (auto tier: reads and summarises only). Without a model, a plain template is used. */
export async function summarise(b: BuyerProfile) {
  const m = summaryLines(b);
  const fallback = `${b.name} is ${b.intent.level} intent (${b.stage}). Interested in ${m.productIntent}; typical volume ${m.volume}; destinations ${m.destinations}; ${m.price}.`;
  const r = await aiJson<{ summary: string }>("customer.summary", { system: withBrief("Customer memory", 'Summarise a buyer profile in two sentences for a charcoal exporter. Use only the facts given. JSON {"summary": text}.'), user: dossier(b), validate: obj<{ summary: string }>({ summary: str(600) }), fallback: { summary: fallback }, level: "normal" });
  return r.value.summary;
}
export async function writeFiles(s: Store, dir: string) {
  fs.mkdirSync(dir, { recursive: true }); const bs = allBuyers(s);
  for (const b of bs) fs.writeFileSync(path.join(dir, `${b.id}.md`), dossier(b, await summarise(b)));
  fs.writeFileSync(path.join(dir, "buyers.csv"), csv(s));
  return { dir, files: bs.length + 1 };
}
