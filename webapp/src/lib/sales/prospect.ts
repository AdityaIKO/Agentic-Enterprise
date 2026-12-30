/** Prospecting, the part without network or model: where to look next, which candidates are real buyers, and what a run taught us.
 *  Every market and product pair is an arm. The next one is drawn by its demand, the owner's margin on that product, what earlier runs there led
 *  to (kept leads, approved outreach, answers, orders), and whether buyers from that market already write to him. So the search follows results. */
import type { Category, Lead, Store } from "../types";
import { marginTable } from "../agents/quote";
import { domainOf, leadKey } from "../agents/leads";
import { MARKETS, ANGLES } from "./markets";
import { reach, routeNote } from "../market/watch";
import type { Arm, ProspectSettings, SalesData } from "./types";

export const sales = (s: Store): SalesData => (s.sales ??= {});
export const DEFAULTS: ProspectSettings = { on: true, time: "04:30", searches: 2, drafts: 4 };                    // before the working day, so its share of the plan's limit has reset by the morning
export function settingsOf(s: Pick<Store, "sales">): ProspectSettings {
  const v = s.sales?.prospecting?.settings ?? {}, int = (x: unknown, d: number, max: number) => (Number.isInteger(x) && (x as number) >= 0 ? Math.min(x as number, max) : d);
  return { on: v.on ?? DEFAULTS.on, time: /^([01]\d|2[0-3]):[0-5]\d$/.test(v.time ?? "") ? v.time! : DEFAULTS.time, searches: int(v.searches, DEFAULTS.searches, 6), drafts: int(v.drafts, DEFAULTS.drafts, 10), markets: v.markets?.filter((x) => MARKETS.some((k) => k.name === x)) };
}

export const armKey = (a: Pick<Arm, "market" | "category">) => `${a.market}|${a.category}`;
const RANK: Record<string, number> = { contacted: 0.5, replied: 2, rfq: 4, won: 10 };
/** What earlier runs on this market and product led to: good outcomes and misses. */
export function record(s: Store, key: string): { good: number; bad: number } {
  let good = 0, bad = 0;
  for (const r of s.sales?.prospecting?.runs ?? []) if (armKey(r.arm) === key && !(r.note && !r.found)) {   // a search that failed says nothing about the market
    bad += r.rejected.length * 0.15 + (r.kept.length ? 0 : 1);
    for (const id of r.kept) { const l = s.leads.find((x) => x.id === id); if (!l) continue; if (l.status === "skip" || l.status === "lost") bad += 1; else good += (l.tier === "A" ? 0.6 : l.tier === "B" ? 0.3 : 0) + (RANK[l.status] ?? 0); }
  }
  return { good, bad };
}
function rng(seed: number) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** A draw from Beta(a, b) through two gamma draws (Marsaglia-Tsang, boosted below 1). */
function beta(a: number, b: number, r: () => number) {
  const g = (k: number): number => { if (k < 1) return g(k + 1) * Math.pow(r() || 1e-9, 1 / k); const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d); for (;;) { const z = Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r()), v = (1 + c * z) ** 3; if (v > 0 && Math.log(r() || 1e-9) < 0.5 * z * z + d - d * v + d * Math.log(v)) return d * v; } };
  const x = g(a), y = g(b); return x / (x + y);
}
export const REST_DAYS = 10;
/** Next places to look, best first. The same market and product rests for REST_DAYS; angles rotate. seed makes a day repeatable. */
export function nextArms(s: Store, n: number, seed: number, now = Date.now(), asked?: string[]): (Arm & { why: string })[] {   // asked: markets the owner named just now; they do not need to rest
  const r = rng(seed), only = asked?.length ? asked : settingsOf(s).markets, runs = s.sales?.prospecting?.runs ?? [], margin = new Map<Category, number>();
  for (const row of marginTable(s.products)) margin.set(row.product.category, Math.max(margin.get(row.product.category) ?? 0, row.marginPerContainer));
  const top = Math.max(1, ...margin.values()), inbound = (m: string) => Object.values(s.buyers ?? {}).filter((b) => b.country === m && now - Date.parse(b.firstSeen) < 60 * 86400000).length;
  const arms = MARKETS.filter((m) => !only?.length || only.includes(m.name)).flatMap((m) => (Object.entries(m.demand) as [Category, number][]).filter(([c]) => margin.has(c)).map(([category, demand]) => {
    const key = `${m.name}|${category}`, past = runs.filter((x) => armKey(x.arm) === key && !(x.note && !x.found)), last = Math.max(0, ...past.map((x) => Date.parse(x.t) - (x.found ? 0 : (REST_DAYS - 2) * 86400000))), rec = record(s, key), inb = inbound(m.name);
    const rested = !!asked?.length || !last || now - last > REST_DAYS * 86400000, score = !rested ? -1 : demand * (0.4 + 0.6 * (margin.get(category)! / top)) * beta(1 + rec.good, 2 + rec.bad, r) * (1 + Math.min(1, inb * 0.25)) * (s.settings.priorityMarkets.includes(m.name) ? 1.2 : 1) * ({ optout: 1, check: 0.9, consent: 0.65 }[m.mail]) * reach(s, m.name), route = routeNote(s, m.name);
    return { market: m.name, category, angle: ANGLES[category][past.length % ANGLES[category].length], score, why: [`demand ${demand}`, `margin USD ${margin.get(category)} per 40ft`, past.length ? `${past.length} earlier run(s), result ${rec.good.toFixed(1)} good to ${rec.bad.toFixed(1)} misses` : "not tried yet", inb ? `${inb} buyer(s) from there wrote to you lately` : "", route ? `less now: ${route.title}` : ""].filter(Boolean).join(", ") };
  })).filter((a) => a.score >= 0).sort((a, b) => b.score - a.score);
  const out: (Arm & { why: string })[] = [], seen = new Set<string>();
  for (const a of arms) { if (out.length >= n) break; if (seen.has(a.market)) continue; seen.add(a.market); out.push({ market: a.market, category: a.category, angle: a.angle, why: a.why }); }   // one search per market a day
  return out;
}

export interface Candidate { name: string; website: string; basedIn: string; type: string; evidence: string; evidenceUrl: string; email: string; fit?: string }   // fit: strong = seen importing or distributing in volume; possible = sells it wholesale; weak = something speaks against a container
const PLACES = /(^|\.)(alibaba|made-in-china|amazon|ebay|aliexpress|wikipedia|facebook|instagram|youtube|pinterest|tiktok|indiamart|tradekey|globalsources|reddit|quora|go4worldbusiness|tradeindia|exportersindia|volza|panjiva|importgenius|europages|kompass|yellowpages|linkedin|tradewheel|ec21|x|twitter|hepsiburada|trendyol|n11|noon|walmart|etsy)\.[a-z.]+$/i;
/** A page on a marketplace or a social network: many companies share that domain, so it says nothing about who writes from it. */
export const sharedSite = (host: string) => PLACES.test(host);
/** Only a public website address: no scheme but http(s), no bare IP, no local name. Links come from web pages, so they are checked before any visit. */
export function publicUrl(u?: string): URL | null {
  if (!u?.trim()) return null;
  try { const x = new URL(/^[a-z]+:\/\//i.test(u.trim()) ? u.trim() : `https://${u.trim()}`), h = x.hostname; if (!/^https?:$/.test(x.protocol) || x.username || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(h) || /\.(local|internal|lan|home|localhost|test|example|invalid)$/i.test(h)) return null; return x; } catch { return null; }
}
export const plain = (x: string) => x.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/\b(gmbh|co|kg|ltd|limited|llc|inc|corp|company|sarl|sal|sa|srl|bv|nv|as|a\.s|sti|ltd\.? sti|tic|ticaret|san|sanayi|trading|import|export|group|est|establishment|e\.?k|ug|pvt|pty|the|and)\b/g, " ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** Is this a company that could buy a container from us? Returns why not. Producers and Indonesian sellers are what a charcoal search mostly returns. */
export function refuse(c: Candidate, market: string, s: Store): string | null {
  const name = c.name.trim(), url = publicUrl(c.website), all = `${name} ${c.evidence}`;
  if (name.length < 3 || name.length > 90 || plain(name).length < 2) return "no usable company name";
  if (/^\s*(PT|CV|UD)\.?\s/.test(name) || /\.id$/i.test(url?.hostname ?? "") || /\bindonesia\b/i.test(`${c.basedIn} ${name}`)) return "an Indonesian seller: a competitor, not a buyer";
  if (c.type === "producer" || /\b(we|they|it|which) (produce|manufacture)s?\b|charcoal (producer|manufacturer|factory)|(producer|manufacturer) and exporter/i.test(all)) return "makes charcoal itself";
  if (c.type === "retailer") return "a retail shop: too small for a container";
  if (c.website && url && PLACES.test(url.hostname)) return "a marketplace or directory page, not the company's own site";
  if (c.basedIn && market && !sameCountry(c.basedIn, market)) return `based in ${c.basedIn}, not in ${market}`;
  if (!c.evidence.trim() || !publicUrl(c.evidenceUrl)) return "no source for the claim";
  const key = leadKey({ companyName: name, country: market, website: url?.toString() }), p = plain(name);
  if (s.leads.some((l) => leadKey(l) === key || (domainOf(l.website) && domainOf(l.website) === domainOf(url?.toString())) || (plain(l.companyName) === p && p.length > 3))) return "already in the lead list";
  return null;
}
const ALSO: Record<string, RegExp> = { turkey: /t[uü]rk/i, "united arab emirates": /uae|emirates|dubai|sharjah|abu dhabi|ajman/i, "south korea": /korea/i, "united kingdom": /uk\b|england|britain|scotland|wales/i, "united states": /usa|u\.s|united states|america/i, netherlands: /netherlands|holland|nederland/i, "saudi arabia": /saudi|ksa/i, germany: /german|deutsch/i };
export const sameCountry = (place: string, market: string) => place.toLowerCase().includes(market.toLowerCase()) || !!ALSO[market.toLowerCase()]?.test(place) || !MARKETS.some((x) => x.name !== market && (place.toLowerCase().includes(x.name.toLowerCase()) || ALSO[x.name.toLowerCase()]?.test(place)));   // a city we cannot place is not held against it

/** The lead record for a kept candidate. */
export function toLead(c: Candidate, market: string, id: string): Lead {
  const url = publicUrl(c.website)?.toString(), type = (["importer", "distributor", "wholesaler"] as string[]).includes(c.type) ? (c.type as Lead["type"]) : c.type === "brand" ? "manufacturer" : "unknown";
  return { id, companyName: c.name.trim(), country: market, website: url, type, notes: c.evidence.slice(0, 500), source: "buyer researcher", status: "new", score: 0, tier: "C", reasons: [], flags: [], outreach: [], createdAt: new Date().toISOString() };
}
