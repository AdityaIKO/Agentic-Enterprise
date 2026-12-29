import "../content/test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { load, transact } from "../store";
import { DATA_DIR } from "../content/media";
import type { Transport } from "../meta/graph";
import { campaignResults } from "../agents/ads";
import { adsProblem, amountIn, countryName, resultsOf, syncMeta, units } from "./meta";
import { lastsDays, period, takeBatch } from "./live";
import { googleKey, googleScript, keyFits, readGoogle, takeGoogle } from "./google";
import { POST as googleRoute } from "@/app/api/ads/google/route";
import { POST as countriesRoute } from "@/app/api/ads/countries/route";
import { DELETE as dropChannel, PATCH as setChannel, POST as addChannel } from "@/app/api/channels/route";

const day = (n: number) => new Date(Date.parse(load().today) - n * 86400000).toISOString().slice(0, 10), cfg = { token: "t".repeat(60), secret: "a".repeat(32), version: "v25.0" };
const talk = (n: number) => [{ action_type: "link_click", value: "40" }, { action_type: "onsite_conversion.messaging_conversation_started_7d", value: String(n) }];
/** A pretend Graph API with made-up campaigns. over: answers for paths that should differ. */
function meta(over: Record<string, unknown> = {}, seen: string[] = []): Transport {
  return async (url) => {
    const u = new URL(url), p = u.pathname.replace(/^\/v[\d.]+\//, ""), b = u.searchParams.get("breakdowns"); seen.push(`${p}${b ? `?${b}` : ""}`); assert.ok(u.searchParams.get("appsecret_proof"));
    const key = `${p}${b ? `?${b}` : ""}`; if (key in over) { const o = over[key] as { status?: number }; return { status: o.status ?? 200, json: o }; }
    const all: Record<string, unknown> = {
      "me/adaccounts": { data: [{ id: "act_2", name: "Old", currency: "IDR", amount_spent: "10" }, { id: "act_1", name: "Kraka test", currency: "IDR", amount_spent: "900000" }] },
      act_1: { id: "act_1", name: "Kraka test", currency: "IDR", account_status: 1, is_prepay_account: true, funding_source_details: { display_string: "Available Balance (Rp400,000 IDR)" } },
      "act_1/campaigns": { data: [{ id: "11", name: "Gulf A", effective_status: "ACTIVE" }, { id: "12", name: "Turkey B", effective_status: "PAUSED", daily_budget: "50000" }] },
      "act_1/adsets": { data: [{ campaign_id: "11", effective_status: "ACTIVE", daily_budget: "75000", targeting: { geo_locations: { countries: ["SA", "AE"], cities: [{ country: "TR" }] } } }] },
      "act_1/insights": u.searchParams.get("after") ? { data: [{ campaign_id: "12", campaign_name: "Turkey B", date_start: day(2), spend: "50000", impressions: "900", inline_link_clicks: "9", actions: [], account_currency: "IDR" }] }
        : { data: [1, 2, 3].map((n) => ({ campaign_id: "11", campaign_name: "Gulf A", date_start: day(n), spend: "70000", impressions: "1000", reach: "800", inline_link_clicks: "20", actions: talk(n), account_currency: "IDR" })), paging: { cursors: { after: "x" }, next: "https://graph.facebook.com/next" } },
      "act_1/insights?country": { data: [{ country: "SA", spend: "150000", impressions: "2000", inline_link_clicks: "40", actions: talk(5) }, { country: "TR", spend: "0" }] },
      "act_1/insights?age,gender": { data: [{ age: "25-34", gender: "male", spend: "210000", actions: talk(6) }] },
      "act_1/insights?publisher_platform": { data: [{ publisher_platform: "instagram", spend: "210000", actions: talk(6) }] },
    };
    return key in all ? { status: 200, json: all[key] } : { status: 400, json: { error: { message: `no ${key}`, code: 100 } } };
  };
}

test("Meta Ads: the account that spent most, every page of results, countries from the targeting, the money left", async () => {
  const seen: string[] = [], r = await syncMeta({ cfg, transport: meta({}, seen) }); assert.deepEqual(r, { ok: true, rows: 4 });
  const s = load(), l = s.ads!.live!.meta!, a = campaignResults(s).find((c) => c.campaign === "Gulf A")!;
  assert.equal(l.account!.id, "act_1"); assert.equal(l.accounts!.length, 2); assert.equal(a.spend, 210000); assert.equal(a.results, 6); assert.equal(a.costPerResult, 35000);
  assert.deepEqual(a.countries, ["Saudi Arabia", "United Arab Emirates", "Turkey"]); assert.deepEqual(l.campaigns!.map((c) => [c.name, c.status, c.budgetDay]), [["Gulf A", "on", 75000], ["Turkey B", "paused", 50000]]);
  assert.equal(l.account!.left!.amount, 400000); assert.equal(lastsDays(s, "meta"), Math.floor(400000 / (260000 / 7))); assert.deepEqual(l.cuts!.country!.map((c) => c.label), ["Saudi Arabia"]); assert.equal(l.cuts!.age![0].label, "25-34, men");
  assert.ok(!JSON.stringify(s).includes(cfg.token), "the token is never kept with the data");
});

test("asked again: the same days are replaced, a renamed campaign keeps its history, countries typed by the owner stay", async () => {
  await countriesRoute(new Request("http://x/", { method: "POST", body: JSON.stringify({ campaign: "Gulf A", countries: "Kuwait" }) }));
  transact((s) => { s.ads!.rows.push({ source: "meta", cid: "11", day: day(80), campaign: "Gulf A", adset: "", ad: "", age: "all", gender: "all", spend: 5000, currency: "IDR", impressions: 1, reach: 1, clicks: 1, results: 1 }); });
  const again = { data: [{ campaign_id: "11", campaign_name: "Gulf new", date_start: day(1), spend: "80000", impressions: "1", inline_link_clicks: "1", actions: talk(2), account_currency: "IDR" }] };
  await syncMeta({ cfg, transport: meta({ "act_1/insights": again, "act_1/campaigns": { data: [{ id: "11", name: "Gulf new", effective_status: "ACTIVE" }] } }) });
  const c = campaignResults(load()); assert.equal(c.length, 1); assert.equal(c[0].campaign, "Gulf new"); assert.equal(c[0].spend, 85000, "one new day and the old one from before the window"); assert.deepEqual(c[0].countries, ["Kuwait"]);
});

test("no permission, no answer, no account: said in words, and the old numbers stay", async () => {
  const before = load().ads!.rows.length, r = await syncMeta({ cfg, transport: async () => ({ status: 400, json: { error: { code: 200, message: "(#200) Ad account owner has NOT granted ads_management or ads_read permission" } } }) });
  assert.equal(r.ok, false); assert.match(r.error!, /ads_read/); assert.match(load().ads!.live!.meta!.error!, /assign the ad account/); assert.equal(load().ads!.rows.length, before);
  assert.match(adsProblem(new Error("fetch failed")), /did not answer/); assert.match((await syncMeta({ cfg: null })).error!, /meta:setup/);
  const money = await syncMeta({ cfg, transport: async (url, i) => (/funding_source/.test(url) ? { status: 403, json: { error: { code: 10, message: "no" } } } : meta({ act_1: { id: "act_1", name: "Kraka test", currency: "IDR", account_status: 1 } })(url, i)) }); assert.ok(money.ok, "the amount left needs more rights than the results: without them the results still come"); assert.equal(load().ads!.live!.meta!.account!.left, undefined); assert.equal(load().ads!.live!.meta!.error, undefined);
});

test("amounts: rupiah has no cents, and the balance is read in both ways of writing", () => {
  assert.equal(units("75000", "IDR"), 75000); assert.equal(units("7500", "USD"), 75); assert.equal(amountIn("Saldo Tersedia (Rp1.234.567 IDR)", "IDR"), 1234567); assert.equal(amountIn("Available balance (Rp1,234,567 IDR)", "IDR"), 1234567); assert.equal(amountIn("Available balance ($1,234.50 USD)", "USD"), 1234.5); assert.equal(amountIn("Visa", "IDR"), undefined);
  assert.equal(resultsOf([{ action_type: "lead", value: "3" }]), 3); assert.equal(resultsOf([]), 0); assert.equal(countryName("TR"), "Turkey"); assert.equal(countryName("SA"), "Saudi Arabia");
});

/** Google's side, pretended: enough of AdsApp for the script to run as it would there. */
function runScript(code: string, o: { status?: number; words?: boolean } = {}) {
  const sent: { url: string; init: any }[] = [], logs: string[] = [], m = (c: number, v: number) => ({ costMicros: String(c * 1e6), impressions: "100", clicks: "10", conversions: v });
  const rows = (q: string) => { if (/FROM campaign WHERE campaign.status/.test(q)) return [{ campaign: { id: 7, name: "Search \"cubes\"", status: "ENABLED" }, campaignBudget: { amountMicros: "50000000000" } }]; if (/FROM campaign WHERE/.test(q)) return [1, 2].map((n) => ({ campaign: { id: 7, name: "Search \"cubes\"" }, segments: { date: day(n) }, metrics: m(40000, 1.5) })); if (/search_term_view/.test(q)) { if (o.words === false) throw new Error("not for this account"); return [{ searchTermView: { searchTerm: "coconut charcoal supplier" }, metrics: m(30000, 1) }]; } if (/user_location_view/.test(q)) return [{ userLocationView: { countryCriterionId: 2682 }, metrics: m(10000, 0) }, { userLocationView: { countryCriterionId: 2682 }, metrics: m(5000, 1) }]; if (/geo_target_constant/.test(q)) return [{ geoTargetConstant: { id: "2682", name: "Saudi Arabia" } }]; throw new Error(q); };
  const ctx = vm.createContext({ AdsApp: { currentAccount: () => ({ getTimeZone: () => "Asia/Jakarta", getCustomerId: () => "123-456-7890", getName: () => "Kraka test", getCurrencyCode: () => "IDR" }), search: (q: string) => { const r = rows(q); let i = 0; return { hasNext: () => i < r.length, next: () => r[i++] }; } },
    Utilities: { formatDate: (d: Date) => d.toISOString().slice(0, 10) }, Logger: { log: (t: string) => logs.push(t) }, UrlFetchApp: { fetch: (url: string, init: any) => { sent.push({ url, init }); return { getResponseCode: () => o.status ?? 200 }; } } });
  vm.runInContext(`${code}\nmain();`, ctx); return { sent, logs };
}

test("Google Ads: the script runs, its message is taken in with the key, and refused without", async () => {
  const key = googleKey(), code = googleScript("https://ops.example.test/", key), { sent, logs } = runScript(code); assert.equal(sent[0].url, "https://ops.example.test/api/ads/google"); assert.match(logs[0], /2 rows/);
  const post = (auth: string, body = sent[0].init.payload) => googleRoute(new Request("http://x/", { method: "POST", headers: { authorization: auth }, body }));
  assert.equal((await post("Bearer wrong")).status, 401); assert.equal((await post(sent[0].init.headers.Authorization)).status, 200);
  const s = load(), c = campaignResults(s).find((x) => x.source === "google")!; assert.equal(c.campaign, 'Search "cubes"'); assert.equal(c.spend, 80000); assert.equal(c.results, 3); assert.equal(s.ads!.live!.google!.campaigns![0].budgetDay, 50000);
  assert.deepEqual(s.ads!.live!.google!.cuts!.country, [{ label: "Saudi Arabia", spend: 15000, impressions: 200, clicks: 20, results: 1 }]); assert.equal(s.ads!.live!.google!.cuts!.words![0].label, "coconut charcoal supplier");
  assert.ok(campaignResults(s).some((x) => x.source === "meta"), "Meta's rows stay"); assert.equal((await post(`Bearer ${key}`, "{}")).status, 400); assert.equal((await post(`Bearer ${key}`, "x")).status, 400);
  assert.equal(fs.statSync(path.join(DATA_DIR, "google-ads.key")).mode & 0o777, 0o600); assert.ok(!JSON.stringify(s).includes(key), "the key is not kept with the data"); googleKey(true); assert.equal(keyFits(`Bearer ${key}`), false, "a new key shuts the old script out");
});

test("Google Ads: a part the account does not have is left out, a wrong key is said, a closed Mac is no error", () => {
  const code = googleScript("https://ops.example.test", googleKey()), r = runScript(code, { words: false }); assert.deepEqual(JSON.parse(r.sent[0].init.payload).words, []); assert.match(r.logs.join(), /Left out/);
  assert.throws(() => runScript(code, { status: 401 }), /Copy the script again/); assert.match(runScript(code, { status: 530 }).logs.join(), /next run sends everything again/);
});

test("Google Ads: nonsense in the message cannot get into the figures", () => {
  const ok = { v: 1, from: day(9), to: day(0), account: { id: "1", name: "A", currency: "IDR" }, campaigns: [{ id: "1", name: "x".repeat(900), status: "ENABLED" }], days: [{ d: day(1), c: "1", cost: -5, impr: "abc", clicks: Infinity, conv: 2 }, { d: "yesterday", c: "1", cost: 1 }, { d: day(50), c: "1", cost: 1 }, null] };
  const b = readGoogle(ok, load().today)!; assert.equal(b.rows.length, 1); assert.deepEqual([b.rows[0].spend, b.rows[0].impressions, b.rows[0].clicks, b.rows[0].results], [0, 0, 0, 2]); assert.equal(b.rows[0].campaign.length, 160);
  for (const bad of [null, {}, { ...ok, v: 2 }, { ...ok, from: "x" }, { ...ok, days: "x" }, { ...ok, from: day(0), to: day(9) }]) assert.equal(readGoogle(bad, load().today), null); assert.equal(takeGoogle({}).ok, false);
});

test("the period: every day is there, dollars become rupiah, and the days before are kept apart", () => {
  const s = { today: "2026-12-29", settings: { idrPerUsd: 16000 }, ads: { imports: [], rows: [["2026-12-29", "IDR", 1000], ["2026-12-23", "USD", 2], ["2026-12-22", "IDR", 500], ["2026-12-01", "IDR", 7]].map(([d, currency, spend]) => ({ source: "meta", day: d, campaign: "c", adset: "", ad: "", age: "all", gender: "all", spend, currency, impressions: 0, reach: 0, clicks: 0, results: 1 })) } } as unknown as Parameters<typeof period>[0];
  const p = period(s, 7); assert.equal(p.lines.length, 7); assert.equal(p.from, "2026-12-23"); assert.equal(p.now.spend, 33000); assert.equal(p.before.spend, 500); assert.equal(p.hasBefore, true); assert.equal(period(s, 90).hasBefore, false);
});

test("a batch of another platform or an older day is never touched, and very old days go", () => {
  transact((s) => { s.ads!.rows.push({ source: "google", cid: "9", day: "2020-01-01", campaign: "old", adset: "", ad: "", age: "all", gender: "all", spend: 1, currency: "IDR", impressions: 0, reach: 0, clicks: 0, results: 0 }); const n = s.ads!.rows.filter((r) => r.source === "meta").length; takeBatch(s, "google", { account: { id: "1", name: "A", currency: "IDR" }, from: day(5), to: day(0), rows: [], campaigns: [] }); assert.equal(s.ads!.rows.filter((r) => r.source === "meta").length, n); assert.ok(!s.ads!.rows.some((r) => r.day === "2020-01-01")); });
});

test("other places: added, typed in rupiah, removed", async () => {
  const ask = (b: unknown) => new Request("http://x/", { method: "POST", body: JSON.stringify(b) }), j = await (await addChannel(ask({ name: "Trade fair Dubai" }))).json() as { id: string }; assert.equal((await addChannel(ask({ name: "trade fair dubai" }))).status, 409); assert.equal((await addChannel(ask({ name: " " }))).status, 400);
  assert.equal((await setChannel(ask({ id: j.id, spendIdr: 17500000, qualifiedRfqs: 4 }))).status, 200); const c = load().channels.find((x) => x.id === j.id)!; assert.equal(c.spendIdr, 17500000); assert.equal(c.spendUsd, +(17500000 / load().settings.idrPerUsd).toFixed(2));
  assert.equal((await setChannel(ask({ id: j.id, spendIdr: -1, qualifiedRfqs: 4 }))).status, 400); assert.equal((await dropChannel(ask({ id: j.id }))).status, 200); assert.equal((await dropChannel(ask({ id: j.id }))).status, 404);
});
