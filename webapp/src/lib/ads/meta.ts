/** Meta Ads: the results of the owner's own ad account through the Marketing API, with the same token as the Page (META_TOKEN) when it has ads_read.
 *  One account: found by itself. Several: the one that spent most, until the owner picks another on the Marketing page.
 *  First time the last 90 days, then the last 28 again each time, because Meta still corrects results that long. */
import { load, transact } from "../store";
import type { AdRow } from "../agents/ads";
import { graph, metaConfig, MetaError, type MetaConfig, type Transport } from "../meta/graph";
import { plain } from "../meta/setup";
import { liveOf, noteError, takeBatch, type Batch, type Cut, type LiveAccount, type LiveCampaign } from "./live";

export const metaReady = () => !!metaConfig();
type J = Record<string, any>;
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const act = (id: string) => `act_${id.replace(/^act_/, "")}`;
/** Meta gives account amounts in the smallest unit; these currencies have none, so the number is the amount. */
const WHOLE = new Set(["IDR", "JPY", "KRW", "VND", "CLP", "COP", "CRC", "HUF", "ISK", "PYG", "TWD"]);
export const units = (v: unknown, cur: string) => num(v) / (WHOLE.has(cur) ? 1 : 100);
/** "Available balance (Rp1,234,567 IDR)" in any language: the amount in it. */
export function amountIn(text: string, cur: string): number | undefined {
  const m = text.match(/\d[\d.,\s]*/); if (!m) return undefined; const t = m[0].replace(/[\s]/g, "").replace(/[.,]$/, "");
  const n = WHOLE.has(cur) ? Number(t.replace(/[.,]\d{2}$/, "").replace(/[.,]/g, "")) : Number(t.replace(/[.,](?=\d{3}(\D|$))/g, "").replace(",", ".")); return Number.isFinite(n) ? n : undefined;
}
const PICK = ["onsite_conversion.messaging_conversation_started_7d", "lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead"];
/** What the ad was for: WhatsApp and Messenger conversations, else filled-in forms. */
export const resultsOf = (actions?: { action_type: string; value: string }[]) => { for (const k of PICK) { const a = actions?.find((x) => x.action_type === k); if (a && num(a.value)) return num(a.value); } return 0; };

const NAMES = new Intl.DisplayNames(["en"], { type: "region" }), OURS: Record<string, string> = { TR: "Turkey", PS: "Palestine", HK: "Hong Kong", MO: "Macao", CI: "Ivory Coast", MM: "Myanmar" };
export const countryName = (iso: string): string => { const k = iso.toUpperCase(); if (OURS[k]) return OURS[k]; try { return NAMES.of(k) ?? iso; } catch { return iso; } };

async function pages(cfg: MetaConfig, path: string, params: Record<string, string | number>, t?: Transport, max = 25): Promise<J[]> {
  const out: J[] = []; let after: string | undefined;
  for (let i = 0; i < max; i++) { const j = await graph<J>(cfg, "GET", path, { limit: 200, ...params, after }, { transport: t }); out.push(...(j.data ?? [])); after = j.paging?.next ? j.paging?.cursors?.after : undefined; if (!after) break; }
  return out;
}
const STATUS: Record<number, string> = { 2: "Meta has switched this ad account off", 3: "The account has an unpaid bill", 7: "Meta is reviewing the account", 8: "A payment is waiting", 9: "The account is in its grace period: pay soon", 100: "The account is being closed", 101: "The account is closed" };
const statusOf = (e: string): LiveCampaign["status"] => (e === "ACTIVE" ? "on" : /ARCHIVED|DELETED/.test(e) ? "ended" : /WITH_ISSUES|DISAPPROVED/.test(e) ? "problem" : "paused");

/** Why Meta would not show the ads, in words the owner can act on. */
export function adsProblem(e: unknown): string {
  const code = e instanceof MetaError ? e.code : undefined, m = (e as Error).message ?? "";
  if (code === 200 || code === 10 || code === 3 || code === 294 || /ads_read|ads_management|permission|not granted/i.test(m)) return "The Meta token may not read the ad account yet. In Meta Business settings, System users, KCMAS: assign the ad account (View performance), generate a new token with ads_read ticked too, then run npm run meta:setup.";
  if (code === 17 || code === 4 || code === 80000 || code === 80004 || /too many calls|request limit/i.test(m)) return "Meta asks KCMAS to wait: too many requests. It tries again by itself.";
  return plain(e);
}
export async function adAccounts(cfg: MetaConfig, t?: Transport): Promise<{ id: string; name: string; currency: string; spent: number }[]> {
  return (await pages(cfg, "me/adaccounts", { fields: "id,name,currency,amount_spent,account_status" }, t, 3)).map((a) => ({ id: act(String(a.id)), name: String(a.name ?? a.id), currency: String(a.currency ?? "IDR"), spent: num(a.amount_spent) })).sort((a, b) => b.spent - a.spent);
}

export async function fetchMeta(cfg: MetaConfig, o: { account?: string; from: string; to: string; transport?: Transport }): Promise<Batch> {
  const t = o.transport, list = await adAccounts(cfg, t).catch((e) => { if (o.account) return []; throw e; }), id = o.account ? act(o.account) : list[0]?.id;
  if (!id) throw new MetaError("ads_read: no ad account is assigned to the token", 200);
  const a = await graph<J>(cfg, "GET", id, { fields: "id,name,currency,account_status,balance,is_prepay_account,funding_source_details" }, { transport: t }).catch(() => graph<J>(cfg, "GET", id, { fields: "id,name,currency,account_status" }, { transport: t }));   // the money fields need more rights than the results
  const cur = String(a.currency ?? "IDR"), text = String(a.funding_source_details?.display_string ?? ""), prepaid = !!a.is_prepay_account || /balance|saldo/i.test(text);
  const account: LiveAccount = { id, name: String(a.name ?? id), currency: cur, ...(STATUS[num(a.account_status)] ? { problem: STATUS[num(a.account_status)] } : {}), ...(prepaid && text ? { left: { text, amount: amountIn(text, cur) } } : {}) };
  const range = JSON.stringify({ since: o.from, until: o.to }), last30 = new Date(Date.parse(o.to) - 29 * 86400000).toISOString().slice(0, 10), short = JSON.stringify({ since: last30, until: o.to }), F = "spend,impressions,reach,inline_link_clicks,actions";
  const [days, camps, sets, country, age, place] = await Promise.all([
    pages(cfg, `${id}/insights`, { level: "campaign", time_increment: 1, time_range: range, fields: `campaign_id,campaign_name,account_currency,${F}` }, t),
    pages(cfg, `${id}/campaigns`, { fields: "id,name,effective_status,daily_budget,issues_info" }, t, 5),
    pages(cfg, `${id}/adsets`, { fields: "campaign_id,effective_status,daily_budget,targeting{geo_locations}" }, t, 5).catch(() => []),
    pages(cfg, `${id}/insights`, { level: "account", breakdowns: "country", time_range: short, fields: F }, t, 3).catch(() => []),
    pages(cfg, `${id}/insights`, { level: "account", breakdowns: "age,gender", time_range: short, fields: F }, t, 3).catch(() => []),
    pages(cfg, `${id}/insights`, { level: "account", breakdowns: "publisher_platform", time_range: short, fields: F }, t, 2).catch(() => []),
  ]);
  const rows: AdRow[] = days.map((r) => ({ source: "meta", cid: String(r.campaign_id), day: String(r.date_start), campaign: String(r.campaign_name ?? r.campaign_id), adset: "", ad: "", age: "all", gender: "all", spend: num(r.spend), currency: String(r.account_currency ?? cur), impressions: num(r.impressions), reach: num(r.reach), clicks: num(r.inline_link_clicks), results: resultsOf(r.actions) }));
  const cut = (xs: J[], label: (r: J) => string): Cut[] => xs.map((r) => ({ label: label(r), spend: num(r.spend), impressions: num(r.impressions), clicks: num(r.inline_link_clicks), results: resultsOf(r.actions) })).filter((c) => c.spend > 0).sort((x, y) => y.spend - x.spend).slice(0, 40);
  const bySet = (cid: string) => sets.filter((x) => String(x.campaign_id) === cid), countries: Record<string, string[]> = {};
  const campaigns = camps.map((c): LiveCampaign => {
    const mine = bySet(String(c.id)), geo = mine.flatMap((x) => { const g = x.targeting?.geo_locations ?? {}; return [...(g.countries ?? []), ...(g.regions ?? []).map((r: J) => r.country), ...(g.cities ?? []).map((r: J) => r.country)]; }).filter(Boolean) as string[];
    if (geo.length) countries[String(c.name)] = [...new Set(geo.map(countryName))].slice(0, 40);
    const day = num(c.daily_budget) || mine.filter((x) => x.effective_status === "ACTIVE").reduce((n, x) => n + num(x.daily_budget), 0), issue = c.issues_info?.[0]?.error_summary;
    return { id: String(c.id), name: String(c.name), status: statusOf(String(c.effective_status)), ...(issue ? { why: String(issue).slice(0, 160) } : {}), ...(day ? { budgetDay: units(day, cur) } : {}) };
  });
  const SEX: Record<string, string> = { male: "men", female: "women" }, PLACE: Record<string, string> = { facebook: "Facebook", instagram: "Instagram", audience_network: "Other apps", messenger: "Messenger", threads: "Threads", whatsapp: "WhatsApp" };
  return { account, accounts: list.map(({ id: x, name, currency }) => ({ id: x, name, currency })), from: o.from, to: o.to, rows, campaigns, countries,
    cuts: { from: last30, to: o.to, country: cut(country, (r) => countryName(String(r.country))), age: cut(age, (r) => `${r.age}${SEX[r.gender] ? `, ${SEX[r.gender]}` : ""}`), place: cut(place, (r) => PLACE[r.publisher_platform] ?? String(r.publisher_platform)) } };
}

const g = globalThis as unknown as { __adsMeta?: boolean };
/** Asks Meta now and keeps the answer. Never throws: what went wrong is shown on the Marketing page. */
export async function syncMeta(o: { transport?: Transport; account?: string; cfg?: MetaConfig | null } = {}): Promise<{ ok: boolean; rows: number; error?: string }> {
  const cfg = o.cfg === undefined ? metaConfig() : o.cfg; if (!cfg) return { ok: false, rows: 0, error: "Meta is not connected yet: run npm run meta:setup on the Mac." };
  if (g.__adsMeta) return { ok: false, rows: 0, error: "KCMAS is asking Meta already." }; g.__adsMeta = true;
  try {
    const s = load(), l = liveOf(s, "meta"), account = o.account ?? s.ads?.account ?? cfg.adAccount, back = l.at && l.account?.id === (account ? act(account) : l.account?.id) ? 28 : 90;
    const b = await fetchMeta(cfg, { account, from: new Date(Date.parse(s.today) - (back - 1) * 86400000).toISOString().slice(0, 10), to: s.today, transport: o.transport });
    transact((x) => { if (l.account && l.account.id !== b.account.id && x.ads) x.ads.rows = x.ads.rows.filter((r) => !(r.source === "meta" && r.cid)); takeBatch(x, "meta", b); });   // another account: its numbers must not mix with the old one's
    return { ok: true, rows: b.rows.length };
  } catch (e) { const error = adsProblem(e); noteError("meta", error); return { ok: false, rows: 0, error }; } finally { g.__adsMeta = false; }
}
