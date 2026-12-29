/** Ad results that come in by themselves: Meta is asked every few hours (ads/meta.ts), Google Ads sends its own (ads/google.ts). Both end here, in the
 *  same rows as a CSV export, so the campaign table, the lead costs and the budget split work the same whatever way the numbers came.
 *  KCMAS only reads: nothing here can change, start or pay for an ad. */
import type { Store } from "../types";
import { audit, load, transact } from "../store";
import { guessCountries, type AdRow, type AdSource } from "../agents/ads";

/** One line of a breakdown: a country, an age group, a placement, a search word. */
export interface Cut { label: string; spend: number; impressions: number; clicks: number; results: number }
export interface LiveCampaign { id: string; name: string; status: "on" | "paused" | "ended" | "problem"; why?: string; budgetDay?: number }
export interface LiveAccount { id: string; name: string; currency: string; problem?: string; left?: { text: string; amount?: number } }
/** What one platform last told us. at: the last time it worked; error: why the last try did not. */
export interface AdLive { at?: string; tried?: string; error?: string; account?: LiveAccount; accounts?: { id: string; name: string; currency: string }[]; campaigns?: LiveCampaign[]; cuts?: { from: string; to: string; country?: Cut[]; age?: Cut[]; place?: Cut[]; words?: Cut[] } }
export interface Batch { account: LiveAccount; accounts?: AdLive["accounts"]; from: string; to: string; rows: AdRow[]; campaigns: LiveCampaign[]; cuts?: AdLive["cuts"]; countries?: Record<string, string[]> }

export const KEEP_DAYS = 400;
const data = (s: Store) => (s.ads ??= { imports: [], rows: [] });
export const liveOf = (s: Store, src: AdSource): AdLive => s.ads?.live?.[src] ?? {};

/** Takes over a batch: the days it covers are replaced for this platform, older days stay. A renamed campaign keeps its history. */
export function takeBatch(s: Store, src: AdSource, b: Batch, now = new Date().toISOString()): void {
  const a = data(s), names = new Map(b.campaigns.map((c) => [c.id, c.name])), oldest = new Date(Date.parse(now) - KEEP_DAYS * 86400000).toISOString().slice(0, 10);
  for (const r of a.rows) if (r.source === src && r.cid && names.has(r.cid) && names.get(r.cid) !== r.campaign) { const n = names.get(r.cid)!; if (a.countries?.[r.campaign] && !a.countries[n]) a.countries[n] = a.countries[r.campaign]; if (a.own?.includes(r.campaign) && !a.own.includes(n)) a.own.push(n); r.campaign = n; }
  a.rows = [...a.rows.filter((r) => r.day >= oldest && !(r.source === src && r.day >= b.from && r.day <= b.to)), ...b.rows];
  for (const n of new Set([...b.rows.map((r) => r.campaign), ...b.campaigns.map((c) => c.name)])) { const known = b.countries?.[n]; if (a.own?.includes(n)) continue; if (known?.length) (a.countries ??= {})[n] = known; else if (!a.countries?.[n]) (a.countries ??= {})[n] = guessCountries(n); }
  const l = ((a.live ??= {})[src] ??= {}), first = !l.at;
  Object.assign(l, { at: now, tried: now, error: undefined, account: b.account, accounts: b.accounts ?? l.accounts, campaigns: b.campaigns, cuts: b.cuts ?? l.cuts });
  if (first) audit(s, "Marketing agent", "ads.connected", `${src === "meta" ? "Meta Ads" : "Google Ads"}: ${b.account.name}, ${b.rows.length} rows, ${b.from} to ${b.to}`);
}
export function noteError(src: AdSource, error: string): void {
  transact((s) => { const l = ((data(s).live ??= {})[src] ??= {}); if (l.error !== error) audit(s, "Marketing agent", "ads.failed", `${src}: ${error}`.slice(0, 300)); l.tried = new Date().toISOString(); l.error = error.slice(0, 400); });
}

// ---------------------------------------------------------------- figures for the page

/** An amount in rupiah. Accounts in dollars are converted at the rate in Settings; other currencies stay as they are and say so. */
export const inIdr = (v: number, cur: string, rate: number) => (cur === "USD" ? v * rate : v);
export interface Totals { spend: number; results: number; clicks: number; impressions: number }
export interface DayLine { day: string; meta: Totals; google: Totals }
const zero = (): Totals => ({ spend: 0, results: 0, clicks: 0, impressions: 0 });
const plus = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const add = (t: Totals, r: AdRow, rate: number) => { t.spend += inIdr(r.spend, r.currency, rate); t.results += r.results; t.clicks += r.clicks; t.impressions += r.impressions; };
/** Every day of the period, also the empty ones, and the same number of days before it to compare with. */
export function period(s: Pick<Store, "today" | "ads" | "settings">, days: number): { from: string; to: string; lines: DayLine[]; now: Totals; before: Totals; hasBefore: boolean } {
  const to = s.today, from = plus(to, 1 - days), was = plus(from, -days), rate = s.settings.idrPerUsd || 1, rows = s.ads?.rows ?? [], now = zero(), before = zero();
  const lines = Array.from({ length: days }, (_, i) => ({ day: plus(from, i), meta: zero(), google: zero() })), at = new Map(lines.map((l) => [l.day, l]));
  for (const r of rows) { const l = at.get(r.day); if (l) { add(l[r.source], r, rate); add(now, r, rate); } else if (r.day >= was && r.day < from) add(before, r, rate); }
  return { from, to, lines, now, before, hasBefore: rows.some((r) => r.day <= was) };
}
/** For how many days the money on the account lasts, at the pace of the last seven full days. */
export function lastsDays(s: Pick<Store, "today" | "ads">, src: AdSource): number | null {
  const left = s.ads?.live?.[src]?.account?.left?.amount; if (left === undefined) return null;
  const from = plus(s.today, -7), spent = (s.ads?.rows ?? []).filter((r) => r.source === src && r.day >= from && r.day < s.today).reduce((a, r) => a + r.spend, 0);
  return spent > 0 ? Math.floor(left / (spent / 7)) : null;
}

// ---------------------------------------------------------------- the clock

export const EVERY_H = 3;
/** Called with everything else every half minute: asks Meta when the last answer is three hours old (one hour after a failure). */
export async function adsTick(now = Date.now()): Promise<boolean> {
  const { metaReady, syncMeta } = await import("./meta"); if (!metaReady()) return false;
  const l = liveOf(load(), "meta"), wait = (l.error ? 1 : EVERY_H) * 3600000; if (l.tried && now - Date.parse(l.tried) < wait) return false;
  await syncMeta(); return true;
}
