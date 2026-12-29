/** Google Ads: a small script inside the owner's own Google Ads account reads the results and sends them here every hour. It needs no API access and no
 *  approval from Google, it can only read, and the owner can delete it in Google Ads at any time. It carries a key made here; without it nothing is
 *  taken in. Each time it sends the last 90 days, so hours when the Mac was closed are filled in by the next one. */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { dataFile, load, transact } from "../store";
import type { AdRow } from "../agents/ads";
import { takeBatch, type Batch, type Cut, type LiveCampaign } from "./live";

const file = () => path.join(path.dirname(dataFile()), "google-ads.key");
/** The key the script signs in with. Made once, kept in a file only the owner of the Mac can read. */
export function googleKey(fresh = false): string {
  if (!fresh) try { const k = fs.readFileSync(file(), "utf8").trim(); if (k.length >= 40) return k; } catch { /* made below */ }
  const k = crypto.randomBytes(30).toString("base64url"); fs.mkdirSync(path.dirname(file()), { recursive: true }); fs.writeFileSync(file(), k, { mode: 0o600 }); return k;
}
/** Does this request carry the key? Without a key file nobody gets in. */
export function keyFits(header: string | null): boolean {
  let k = ""; try { k = fs.readFileSync(file(), "utf8").trim(); } catch { return false; }
  const got = Buffer.from((header ?? "").replace(/^Bearer\s+/i, "")), want = Buffer.from(k); return k.length >= 40 && got.length === want.length && crypto.timingSafeEqual(got, want);
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) && x >= 0 && x < 1e13 ? x : 0; }, t = (v: unknown, max = 160) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
/** The message of the script, checked field by field. Money comes in millionths. Null when it is not one of ours. */
export function readGoogle(x: any, today: string): Batch | null {
  if (!x || x.v !== 1 || !x.account || !Array.isArray(x.days) || !Array.isArray(x.campaigns) || !DAY.test(x.from) || !DAY.test(x.to) || x.from > x.to) return null;
  const cur = /^[A-Z]{3}$/.test(x.account.currency) ? x.account.currency : "IDR", campaigns: LiveCampaign[] = x.campaigns.slice(0, 500).map((c: any) => ({ id: t(c.id, 30), name: t(c.name) || t(c.id, 30), status: c.status === "ENABLED" ? "on" : c.status === "REMOVED" ? "ended" : "paused", ...(n(c.budget) ? { budgetDay: n(c.budget) / 1e6 } : {}) }));
  const name = new Map(campaigns.map((c) => [c.id, c.name])), rows: AdRow[] = x.days.slice(0, 40000).filter((d: any) => DAY.test(d?.d) && d.d >= x.from && d.d <= x.to).map((d: any): AdRow => ({ source: "google", cid: t(d.c, 30), day: d.d, campaign: name.get(t(d.c, 30)) ?? (t(d.n) || t(d.c, 30)), adset: "", ad: "", age: "all", gender: "all", spend: n(d.cost) / 1e6, currency: cur, impressions: n(d.impr), reach: 0, clicks: n(d.clicks), results: n(d.conv) }));
  const cut = (xs: unknown): Cut[] => (Array.isArray(xs) ? xs : []).slice(0, 60).map((c: any) => ({ label: t(c?.l, 100), spend: n(c?.cost) / 1e6, impressions: n(c?.impr), clicks: n(c?.clicks), results: n(c?.conv) })).filter((c) => c.label && (c.spend || c.clicks));
  return { account: { id: t(x.account.id, 30), name: t(x.account.name) || "Google Ads", currency: cur }, from: x.from, to: x.to > today ? today : x.to, rows, campaigns, cuts: { from: t(x.cutsFrom, 10), to: x.to, country: cut(x.countries), words: cut(x.words) } };
}
export function takeGoogle(x: unknown): { ok: boolean; rows: number } { const b = readGoogle(x, load().today); if (!b) return { ok: false, rows: 0 }; transact((s) => takeBatch(s, "google", b)); return { ok: true, rows: b.rows.length }; }

/** The script to paste in Google Ads (Tools, Bulk actions, Scripts), with this KCMAS's address and key filled in. */
export const googleScript = (base: string, key: string) => `// KCMAS: sends the results of this Google Ads account to your KCMAS. It only reads; it changes nothing in your ads.
// Do not share this text: the key below opens the door for ad results.
var ADDRESS = ${JSON.stringify(`${base.replace(/\/+$/, "")}/api/ads/google`)};
var KEY = ${JSON.stringify(key)};

function main() {
  var account = AdsApp.currentAccount(), zone = account.getTimeZone(), day = 24 * 60 * 60 * 1000, now = new Date();
  var date = function (daysAgo) { return Utilities.formatDate(new Date(now.getTime() - daysAgo * day), zone, "yyyy-MM-dd"); };
  var from = date(89), to = date(0), short = date(29);
  var between = function (a) { return " segments.date BETWEEN '" + a + "' AND '" + to + "'"; };
  var read = function (query, each) { var out = [], rows = AdsApp.search(query); while (rows.hasNext()) { out.push(each(rows.next())); } return out; };
  var maybe = function (work) { try { return work(); } catch (e) { Logger.log("Left out: " + e); return []; } };
  var sums = function (m) { return { cost: Number(m.costMicros || 0), impr: Number(m.impressions || 0), clicks: Number(m.clicks || 0), conv: Number(m.conversions || 0) }; };
  var METRICS = "metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions";

  var data = { v: 1, from: from, to: to, cutsFrom: short, account: { id: account.getCustomerId(), name: account.getName(), currency: account.getCurrencyCode() } };
  data.campaigns = read("SELECT campaign.id, campaign.name, campaign.status, campaign_budget.amount_micros FROM campaign WHERE campaign.status != 'REMOVED'", function (r) {
    return { id: String(r.campaign.id), name: r.campaign.name, status: r.campaign.status, budget: Number((r.campaignBudget || {}).amountMicros || 0) };
  });
  data.days = read("SELECT campaign.id, campaign.name, segments.date, " + METRICS + " FROM campaign WHERE" + between(from), function (r) {
    var x = sums(r.metrics); x.d = r.segments.date; x.c = String(r.campaign.id); x.n = r.campaign.name; return x;
  }).filter(function (x) { return x.cost || x.impr; });
  data.words = maybe(function () {
    return read("SELECT search_term_view.search_term, " + METRICS + " FROM search_term_view WHERE" + between(short) + " ORDER BY metrics.cost_micros DESC LIMIT 40", function (r) { var x = sums(r.metrics); x.l = r.searchTermView.searchTerm; return x; });
  });
  data.countries = maybe(function () {
    var byId = {}, ids = [];
    read("SELECT user_location_view.country_criterion_id, " + METRICS + " FROM user_location_view WHERE" + between(short), function (r) {
      var id = String(r.userLocationView.countryCriterionId), x = sums(r.metrics), old = byId[id];
      if (!old) { byId[id] = x; ids.push(id); } else { old.cost += x.cost; old.impr += x.impr; old.clicks += x.clicks; old.conv += x.conv; }
    });
    if (!ids.length) return [];
    return read("SELECT geo_target_constant.id, geo_target_constant.name FROM geo_target_constant WHERE geo_target_constant.id IN (" + ids.join(",") + ")", function (r) { var x = byId[String(r.geoTargetConstant.id)]; x.l = r.geoTargetConstant.name; return x; });
  });

  var answer = UrlFetchApp.fetch(ADDRESS, { method: "post", contentType: "application/json", headers: { Authorization: "Bearer " + KEY }, payload: JSON.stringify(data), muteHttpExceptions: true });
  var code = answer.getResponseCode();
  if (code === 200) Logger.log("Sent to KCMAS: " + data.days.length + " rows.");
  else if (code === 401) throw new Error("KCMAS does not know this key. Copy the script again from the Marketing page.");
  else Logger.log("KCMAS did not answer (" + code + "). Is the Mac open? The next run sends everything again.");
}
`;
