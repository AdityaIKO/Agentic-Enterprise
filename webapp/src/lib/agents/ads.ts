/** Ad results: Meta Ads Manager and Google Ads report exports (CSV), joined to the Lead registry.
 *  Ads Manager counts conversations; the registry knows which of those buyers became real leads. Joining the two gives the cost per lead at
 *  each stage, so the budget can follow buyer quality, not just cheap conversations. Read-only: the agent reads results and suggests a
 *  budget split; the owner changes ads himself. The same rows are filled by themselves once Meta or Google Ads is connected (lib/ads). */
import type { Store } from "../types";
import { audit } from "../store";
import { budgetPlan, type BudgetRow } from "./marketing";
import { liveRecords, STAGES } from "./registry";

export type AdSource = "meta" | "google";
export interface AdRow {
  cid?: string;               // the platform's own campaign number, when the row came by itself (ads/live.ts)
  source: AdSource; day: string; campaign: string; adset: string; ad: string; age: string; gender: string;
  spend: number; currency: string; impressions: number; reach: number; clicks: number;
  results: number;            // Meta: messaging conversations started; Google: conversions
}
export interface AdImport { id: string; t: string; file: string; source: AdSource; rows: number; from: string; to: string; replaced: number }
export interface AdData { imports: AdImport[]; rows: AdRow[]; countries?: Record<string, string[]>; own?: string[] /* campaigns whose countries the owner typed */; account?: string /* the Meta ad account the owner picked */; live?: Partial<Record<AdSource, import("../ads/live").AdLive>> }

/** RFC 4180 CSV: quotes, commas and line breaks inside quotes. */
export function parseCsv(text: string): string[][] {
  const out: string[][] = []; let row: string[] = [], f = "", q = false;
  const t = text.replace(/^﻿/, "");
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; continue; }
    if (c === '"') q = true; else if (c === ",") { row.push(f); f = ""; } else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; row.push(f); out.push(row); row = []; f = ""; } else f += c;
  }
  if (f || row.length) { row.push(f); out.push(row); }
  return out.filter((r) => r.some((x) => x.trim()));
}
const num = (v?: string) => { if (!v) return 0; const n = Number(v.replace(/[^0-9.\-]/g, "")); return Number.isFinite(n) ? n : 0; };
const col = (h: string[], ...names: string[]) => { for (const n of names) { const i = h.findIndex((x) => x.trim().toLowerCase() === n.toLowerCase()); if (i >= 0) return i; } for (const n of names) { const i = h.findIndex((x) => x.trim().toLowerCase().startsWith(n.toLowerCase())); if (i >= 0) return i; } return -1; };
const isoDay = (v: string) => { const m = v.match(/(\d{4})-(\d{2})-(\d{2})/); if (m) return m[0]; const d = new Date(v); return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : ""; };

export function detectSource(text: string): AdSource | null {
  const head = text.slice(0, 4000).toLowerCase();
  if (head.includes("ad set name") && head.includes("amount spent")) return "meta";
  if ((head.includes("campaign") && (head.includes("impr.") || head.includes("cost"))) && !head.includes("ad set name")) return "google";
  return null;
}

/** Ads Manager export: one row per campaign, ad set, ad, day and (optionally) age and gender. The totals row (no campaign) is skipped. */
export function parseMeta(text: string): { rows: AdRow[]; warnings: string[] } {
  const t = parseCsv(text), h = t[0] ?? [], w: string[] = [];
  const c = { camp: col(h, "Campaign name"), set: col(h, "Ad set name"), ad: col(h, "Ad name"), day: col(h, "Day", "Reporting starts"), age: col(h, "Age"), gen: col(h, "Gender"),
    spend: col(h, "Amount spent"), cur: col(h, "Currency"), imp: col(h, "Impressions"), reach: col(h, "Reach"), clicks: col(h, "Link clicks"), res: col(h, "Messaging conversations started", "Results", "Leads") };
  if (c.camp < 0 || c.spend < 0) return { rows: [], warnings: ["This does not look like an Ads Manager export: it needs 'Campaign name' and 'Amount spent' columns."] };
  if (c.day < 0) w.push("No 'Day' column: results are counted on the report's start date. Export with the Day breakdown for weekly trends.");
  if (c.res < 0) w.push("No 'Messaging conversations started' or 'Results' column: conversations show as 0.");
  const cur = c.cur >= 0 ? "" : (h[c.spend].match(/\(([A-Z]{3})\)/)?.[1] ?? "");
  const rows = t.slice(1).filter((r) => r[c.camp]?.trim()).map((r) => ({
    source: "meta" as const, day: isoDay(r[c.day] ?? ""), campaign: r[c.camp].trim(), adset: (r[c.set] ?? "").trim(), ad: (r[c.ad] ?? "").trim(),
    age: c.age >= 0 ? r[c.age] || "all" : "all", gender: c.gen >= 0 ? r[c.gen] || "all" : "all",
    spend: num(r[c.spend]), currency: (c.cur >= 0 ? r[c.cur] : cur) || "IDR", impressions: num(r[c.imp]), reach: num(r[c.reach]), clicks: num(r[c.clicks]), results: num(r[c.res]),
  })).filter((r) => r.day);
  return { rows, warnings: w };
}

/** Google Ads report download: a title line and a date line first, then the header ("Campaign", "Day", "Cost", "Impr.", "Clicks", "Conversions").
 *  Total rows are skipped. Built from Google's documented report columns; check the first import against Google Ads. */
export function parseGoogle(text: string): { rows: AdRow[]; warnings: string[] } {
  const t = parseCsv(text.includes("\t") && !text.includes(",") ? text.replace(/\t/g, ",") : text), w: string[] = [];
  const hi = t.findIndex((r) => col(r, "Campaign") >= 0 && (col(r, "Cost") >= 0 || col(r, "Impr.", "Impressions") >= 0));
  if (hi < 0) return { rows: [], warnings: ["This does not look like a Google Ads report: it needs 'Campaign' and 'Cost' columns."] };
  const h = t[hi], c = { camp: col(h, "Campaign"), set: col(h, "Ad group"), day: col(h, "Day", "Date"), cost: col(h, "Cost"), cur: col(h, "Currency code", "Currency"), imp: col(h, "Impr.", "Impressions"), clicks: col(h, "Clicks"), res: col(h, "Conversions") };
  if (c.day < 0) w.push("No 'Day' column: add the Day segment in Google Ads for weekly trends. Rows without a day are skipped.");
  const rows = t.slice(hi + 1).filter((r) => r[c.camp]?.trim() && !/^total/i.test(r[c.camp].trim()) && !/^total/i.test((r[0] ?? "").trim())).map((r) => ({
    source: "google" as const, day: isoDay(r[c.day] ?? ""), campaign: r[c.camp].trim(), adset: c.set >= 0 ? (r[c.set] ?? "").trim() : "", ad: "", age: "all", gender: "all",
    spend: num(r[c.cost]), currency: c.cur >= 0 ? r[c.cur] || "IDR" : "IDR", impressions: num(r[c.imp]), reach: 0, clicks: num(r[c.clicks]), results: num(r[c.res]),
  })).filter((r) => r.day);
  return { rows, warnings: w };
}

const key = (r: AdRow) => [r.source, r.day, r.campaign, r.adset, r.ad, r.age, r.gender].join("|");
/** Adds an export. Rows for the same source, day, campaign, ad set, ad, age and gender replace older ones, so importing an overlapping period twice is safe. */
export function importAds(s: Store, text: string, file = "report.csv"): { source?: AdSource; added: number; replaced: number; from?: string; to?: string; campaigns: string[]; warnings: string[] } {
  const src = detectSource(text);
  if (!src) return { added: 0, replaced: 0, campaigns: [], warnings: ["Not recognised. Upload an Ads Manager export (with 'Campaign name', 'Ad set name', 'Amount spent') or a Google Ads report (with 'Campaign', 'Cost')."] };
  const p = src === "meta" ? parseMeta(text) : parseGoogle(text);
  if (!p.rows.length) return { source: src, added: 0, replaced: 0, campaigns: [], warnings: p.warnings.length ? p.warnings : ["No campaign rows with a day were found."] };
  const ads = (s.ads ??= { imports: [], rows: [] });
  const fresh = new Map(p.rows.map((r) => [key(r), r]));
  // the same breakdown for the same days: replace; a different breakdown (age/gender vs none) for the same days would double count, so it replaces too
  const days = new Set(p.rows.map((r) => `${r.source}|${r.day}|${r.campaign}`));
  const before = ads.rows.length;
  ads.rows = ads.rows.filter((r) => !days.has(`${r.source}|${r.day}|${r.campaign}`));
  const replaced = before - ads.rows.length;
  ads.rows.push(...fresh.values());
  const ds = p.rows.map((r) => r.day).sort(), from = ds[0], to = ds[ds.length - 1];
  ads.imports.push({ id: `AI-${ads.imports.length + 1}`, t: new Date().toISOString(), file: file.slice(0, 120), source: src, rows: fresh.size, from, to, replaced });
  for (const c of new Set(p.rows.map((r) => r.campaign))) if (!ads.countries?.[c]) (ads.countries ??= {})[c] = guessCountries(c);
  audit(s, "Marketing agent", "ads.imported", `${src} ${file}: ${fresh.size} rows, ${from} to ${to}, ${replaced} older rows replaced`);
  return { source: src, added: fresh.size, replaced, from, to, campaigns: [...new Set(p.rows.map((r) => r.campaign))], warnings: p.warnings };
}

const GULF = ["Saudi Arabia", "United Arab Emirates", "Kuwait", "Qatar", "Bahrain", "Oman", "Iraq", "Yemen", "Jordan", "Lebanon", "Syria", "Egypt"];
/** A first guess of the countries a campaign targets, from its name. The owner corrects it on the Marketing page. */
export function guessCountries(name: string): string[] {
  const n = name.toLowerCase(), out: string[] = [];
  if (/turk/.test(n)) out.push("Turkey");
  if (/gulf|arab/.test(n)) out.push(...GULF);
  if (/brazil|portugu/.test(n)) out.push("Brazil");
  if (/australia|oceania/.test(n)) out.push("Australia", "New Zealand");
  if (/japan/.test(n)) out.push("Japan");
  if (/korea/.test(n)) out.push("South Korea");
  return [...new Set(out)];
}

export interface CampaignResult {
  source: AdSource; campaign: string; from: string; to: string; spend: number; currency: string; impressions: number; clicks: number; results: number;
  costPerResult: number | null; countries: string[];
  leads: number; engaged: number; specsKnown: number; quoted: number; orders: number; costPerQualified: number | null; leadIds: string[];
}
const reached = (st: string, min: string) => (STAGES as readonly string[]).indexOf(st) >= (STAGES as readonly string[]).indexOf(min);

/** Which campaign brought each inbound lead: the buyer's country is one the campaign targets and the first message came while it ran
 *  (up to 3 days after its last day). A lead that matches two campaigns goes to the one that spent more that week. Approximate by design:
 *  Ads Manager does not tell us which buyer came from which ad. A lead whose first message was a website-form template is not counted. */
export function attribute(s: Store): Map<string, string> {
  const rows = s.ads?.rows ?? [], out = new Map<string, string>(); if (!rows.length) return out;
  const camps = [...new Set(rows.map((r) => `${r.source}|${r.campaign}`))].map((k) => {
    const [source, campaign] = k.split("|"); const rs = rows.filter((r) => r.source === source && r.campaign === campaign && r.spend > 0);
    const days = rs.map((r) => r.day).sort();
    return { k, campaign, countries: (s.ads?.countries?.[campaign] ?? []).map((c) => c.toLowerCase()), from: days[0], to: days[days.length - 1], rs };
  }).filter((c) => c.from);
  for (const r of liveRecords(s)) {
    if (r.origin !== "inbound" || !r.buyerId) continue;
    const b = s.buyers?.[r.buyerId]; if (!b?.country) continue;
    const first = s.inquiries.filter((i) => i.leadId === r.id).sort((a, x) => a.createdAt.localeCompare(x.createdAt))[0];
    if (first?.opener?.source === "web-form") continue;
    const day = (b.firstSeen ?? r.createdAt).slice(0, 10), end = (d: string) => new Date(Date.parse(d) + 3 * 86400000).toISOString().slice(0, 10);
    const fit = camps.filter((c) => c.countries.includes(b.country!.toLowerCase()) && day >= c.from && day <= end(c.to));
    if (!fit.length) continue;
    const spendNear = (c: (typeof camps)[number]) => c.rs.filter((x) => Math.abs(Date.parse(x.day) - Date.parse(day)) <= 7 * 86400000).reduce((a, x) => a + x.spend, 0);
    out.set(r.id, fit.sort((a, x) => spendNear(x) - spendNear(a))[0].k);
  }
  return out;
}

/** since: only the days from then on, and only the leads who first wrote from then on. */
export function campaignResults(s: Store, since = ""): CampaignResult[] {
  const rows = (s.ads?.rows ?? []).filter((r) => r.day >= since), att = attribute(s), recs = liveRecords(s).filter((r) => ((r.buyerId ? s.buyers?.[r.buyerId]?.firstSeen : undefined) ?? r.createdAt).slice(0, 10) >= since);
  const groups = new Map<string, AdRow[]>(); for (const r of rows) { const k = `${r.source}|${r.campaign}`; groups.set(k, [...(groups.get(k) ?? []), r]); }
  return [...groups.entries()].map(([k, rs]) => {
    const days = rs.map((r) => r.day).sort(), sum = (f: (r: AdRow) => number) => rs.reduce((a, r) => a + f(r), 0);
    const spend = sum((r) => r.spend), results = sum((r) => r.results);
    const leads = recs.filter((r) => att.get(r.id) === k), q = (min: string) => leads.filter((r) => reached(r.lastMain, min)).length;
    const specs = q("specs_known");
    return { source: rs[0].source, campaign: rs[0].campaign, from: days[0], to: days[days.length - 1], spend, currency: rs[0].currency, impressions: sum((r) => r.impressions), clicks: sum((r) => r.clicks), results,
      costPerResult: results ? spend / results : null, countries: s.ads?.countries?.[rs[0].campaign] ?? [],
      leads: leads.length, engaged: q("engaged"), specsKnown: specs, quoted: q("quoted"), orders: q("order"), costPerQualified: specs ? spend / specs : null, leadIds: leads.map((r) => r.id) };
  }).sort((a, b) => b.spend - a.spend);
}

/** Spend and results per ISO week and campaign, oldest first. */
export function weekly(s: Store) {
  const wk = (d: string) => { const t = new Date(d + "T00:00:00Z"); const day = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - day); return t.toISOString().slice(0, 10); };
  const m = new Map<string, { week: string; campaign: string; spend: number; results: number }>();
  for (const r of s.ads?.rows ?? []) { const k = `${wk(r.day)}|${r.campaign}`; const e = m.get(k) ?? { week: wk(r.day), campaign: r.campaign, spend: 0, results: 0 }; e.spend += r.spend; e.results += r.results; m.set(k, e); }
  return [...m.values()].sort((a, b) => a.week.localeCompare(b.week) || b.spend - a.spend);
}

/** Age and gender cells with enough spend to say something, cheapest per result first. */
export function audienceCells(s: Store, minSpendShare = 0.03) {
  const rows = (s.ads?.rows ?? []).filter((r) => r.age !== "all"), total = rows.reduce((a, r) => a + r.spend, 0);
  const m = new Map<string, { age: string; gender: string; spend: number; results: number; impressions: number }>();
  for (const r of rows) { const k = `${r.age}|${r.gender}`; const e = m.get(k) ?? { age: r.age, gender: r.gender, spend: 0, results: 0, impressions: 0 }; e.spend += r.spend; e.results += r.results; e.impressions += r.impressions; m.set(k, e); }
  return [...m.values()].filter((c) => total && c.spend / total >= minSpendShare).map((c) => ({ ...c, costPerResult: c.results ? c.spend / c.results : null }))
    .sort((a, b) => (a.costPerResult ?? Infinity) - (b.costPerResult ?? Infinity));
}

/** Thompson sampling over campaigns, on qualified leads (specs known or further) when the registry has enough of them, else on conversations. */
export function adBudget(s: Store, weeklyIdr: number, since = ""): { basis: "qualified leads" | "conversations"; rows: BudgetRow[] } {
  const c = campaignResults(s, since).filter((x) => x.spend > 0), rate = s.settings.idrPerUsd || 1;
  const qualified = c.reduce((a, x) => a + x.specsKnown, 0), basis = qualified >= 5 ? "qualified leads" : "conversations";
  const toUsd = (v: number, cur: string) => (cur === "USD" ? v : v / rate);
  const plan = budgetPlan(c.map((x) => ({ id: x.campaign, name: x.campaign, spendUsd: toUsd(x.spend, x.currency), qualifiedRfqs: basis === "qualified leads" ? x.specsKnown : x.results })), toUsd(weeklyIdr, "IDR"));
  return { basis, rows: plan.map((r) => ({ ...r, suggestedUsd: Math.round((r.suggestedPct / 100) * weeklyIdr) })) };   // suggestedUsd carries IDR here; the page labels it
}
