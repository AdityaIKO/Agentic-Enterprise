import "../content/test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import { transact, transactAsync, load } from "../store";
import { parseCsv, parseMeta, parseGoogle, detectSource, importAds, campaignResults, weekly, audienceCells, adBudget, guessCountries } from "./ads";
import { logLeadMessage } from "./leadin";

const today = new Date().toISOString().slice(0, 10), ago = (n: number) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
// made-up rows in the Ads Manager export layout (a totals row first, then campaign rows by day, age and gender)
const META = [
  "Account name,Campaign name,Ad set name,Ad name,Age,Gender,Day,Reach,Impressions,Currency,Amount spent (IDR),Link clicks,Messaging conversations started,Leads,Reporting starts,Reporting ends",
  `,,,,,,,900,1200,IDR,300000,30,12,,${ago(6)},${today}`,
  `Demo,"Demo - Turkish - Coconut - B2B",Turkish B2B Importer,"Turkish ad, cubes",25-34,male,${ago(2)},300,400,IDR,150000,10,3,,${ago(2)},${ago(2)}`,
  `Demo,"Demo - Turkish - Coconut - B2B",Turkish B2B Importer,"Turkish ad, cubes",35-44,male,${ago(1)},200,300,IDR,50000,5,1,,${ago(1)},${ago(1)}`,
  `Demo,Demo - Gulf Arabic - WhatsApp,Gulf B2B,Arabic BBQ,25-34,male,${ago(2)},400,500,IDR,100000,15,8,,${ago(2)},${ago(2)}`,
].join("\n");
const GOOGLE = ["Campaign report", `${ago(7)} - ${today}`, "Campaign,Day,Currency code,Cost,Impr.,Clicks,Conversions",
  `Search - Charcoal Importers,${ago(3)},IDR,"120,000",800,40,2`, `Search - Charcoal Importers,${ago(2)},IDR,"80,000",600,25,1`, "Total: Campaigns,,IDR,\"200,000\",1400,65,3"].join("\n");

test("CSV parsing keeps quoted commas; the export type is recognised", () => {
  assert.deepEqual(parseCsv('a,"b, c",d\n1,"x ""y""",3'), [["a", "b, c", "d"], ["1", 'x "y"', "3"]]);
  assert.equal(detectSource(META), "meta"); assert.equal(detectSource(GOOGLE), "google"); assert.equal(detectSource("hello,world"), null);
});

test("Ads Manager export: the totals row is skipped, campaign rows kept per day, age and gender", () => {
  const p = parseMeta(META);
  assert.equal(p.rows.length, 3); assert.equal(p.rows[0].campaign, "Demo - Turkish - Coconut - B2B"); assert.equal(p.rows[0].ad, "Turkish ad, cubes");
  assert.equal(p.rows[0].spend, 150000); assert.equal(p.rows[0].results, 3); assert.equal(p.rows[0].currency, "IDR");
});

test("Google Ads report: title lines and the total row are skipped, thousands separators read", () => {
  const p = parseGoogle(GOOGLE);
  assert.equal(p.rows.length, 2); assert.equal(p.rows[0].spend, 120000); assert.equal(p.rows[0].results, 2); assert.equal(p.rows[0].source, "google");
});

test("countries guessed from the campaign name", () => {
  assert.deepEqual(guessCountries("KrakaCoal - Turkish - Coconut Charcoal - B2B"), ["Turkey"]);
  assert.ok(guessCountries("KrakaCoal - Gulf Arabic - WhatsApp").includes("Iraq"));
  assert.deepEqual(guessCountries("KrakaCoal - Brazil Portuguese"), ["Brazil"]);
});

test("import is safe to repeat, and a campaign's leads and stages come from the registry", async () => {
  const r = await transactAsync((s) => logLeadMessage(s, "+90 533 101 4455", "Merhaba, 1x40ft hindistan cevizi nargile kömürü, 26 mm küp, Mersin"));
  assert.equal(r.kind, "inquiry");
  const a = transact((s) => importAds(s, META, "meta.csv")); assert.equal(a.source, "meta"); assert.equal(a.added, 3);
  const b = transact((s) => importAds(s, META, "meta.csv")); assert.equal(b.replaced, 3); assert.equal(load().ads!.rows.length, 3, "same days replaced, not doubled");
  transact((s) => importAds(s, GOOGLE, "google.csv"));
  const c = campaignResults(load()), tr = c.find((x) => x.campaign.includes("Turkish"))!;
  assert.equal(tr.spend, 200000); assert.equal(tr.results, 4); assert.equal(tr.costPerResult, 50000);
  assert.equal(tr.leads, 1, "the Turkish buyer who wrote while the campaign ran"); assert.equal(tr.specsKnown, 1); assert.equal(tr.costPerQualified, 200000);
  assert.equal(c.find((x) => x.campaign.includes("Gulf"))!.leads, 0);
  assert.ok(c.some((x) => x.source === "google" && x.spend === 200000));
  assert.ok(weekly(load()).length >= 2); assert.ok(audienceCells(load()).length >= 1);
  const plan = adBudget(load(), 500000);
  assert.equal(plan.basis, "conversations", "fewer than 5 qualified leads: ranked on conversations");
  assert.equal(plan.rows.reduce((x, y) => x + y.suggestedPct, 0) >= 98, true);
});

test("an unrecognised file is refused with a reason", () => {
  const r = transact((s) => importAds(s, "name,price\nx,1", "other.csv"));
  assert.equal(r.added, 0); assert.match(r.warnings[0], /Not recognised/);
});
