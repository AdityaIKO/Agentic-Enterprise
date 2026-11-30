import "../content/test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "../store";
import type { Store } from "../types";
import type { AiConfig } from "../ai/gateway";
import { site, siteConfig, forgetSiteLogin, type Fetcher } from "./client";
import { fileSiteLeads, siteData, formText } from "./leads";
import { writeArticle, topics, proposeDraft, postDraft, overlap } from "./blog";

const cfg = { url: "https://site.test", apiKey: "K", email: "kcmas@site.test", password: "pw" };
function fakeSite(routes: Record<string, (body: any, h: Record<string, string>) => { status?: number; json: unknown }>) {
  const calls: string[] = [];
  const f: Fetcher = async (url, init) => {
    const u = new URL(url), key = `${init.method} ${u.hostname === "identitytoolkit.googleapis.com" ? "login" : u.pathname}`; calls.push(key);
    const r = routes[key]; if (!r) return { status: 404, json: { error: `no route ${key}` } };
    const o = r(init.body ? JSON.parse(init.body) : undefined, init.headers ?? {}); return { status: o.status ?? 200, json: o.json };
  };
  return { f, calls };
}

test("config needs all four settings", () => {
  assert.equal(siteConfig({ SITE_URL: "x" }), null);
  assert.equal(siteConfig({ SITE_URL: "https://a.com/", SITE_FIREBASE_API_KEY: "k", SITE_EMAIL: "e", SITE_PASSWORD: "p" })!.url, "https://a.com");
});

test("login once, Bearer on every call, a fresh login after a 401; a bad password says so", async () => {
  forgetSiteLogin(); let logins = 0, first = true;
  const s = fakeSite({ "POST login": (b) => (logins++, assert.equal(b.email, cfg.email), { json: { idToken: `T${logins}` } }),
    "GET /api/admin/leads/form": (_b, h) => { if (first) { first = false; return { status: 401, json: { error: "expired" } }; } assert.equal(h.authorization, "Bearer T2"); return { json: { leads: [] } }; } });
  assert.deepEqual(await site(cfg, s.f).formLeads(), []);
  assert.equal(logins, 2);
  forgetSiteLogin();
  const bad = fakeSite({ "POST login": () => ({ status: 400, json: { error: { message: "INVALID_LOGIN_CREDENTIALS" } } }) });
  await assert.rejects(site(cfg, bad.f).articles(), /Website login failed: INVALID_LOGIN_CREDENTIALS/);
});

test("website leads are filed once each through the lead door; no phone number is counted, not filed", async () => {
  const s = structuredClone(load()) as Store; s.platform = {}; const before = s.inquiries.length;
  const form = [{ id: "f1", name: "Adnan", country: "Iraq", whatsapp: "+964 770 885 0290", grade: "Platinum", message: "Need 1 container shisha charcoal cubes 25mm", createdAt: "2026-08-25T10:00:00Z" },
    { id: "f2", name: "No phone", country: "Iraq", whatsapp: "", message: "price?", createdAt: "2026-08-26T10:00:00Z" }];
  const r1 = await fileSiteLeads(s, form, []);
  assert.deepEqual(r1, { filed: 1, noPhone: 1 });
  assert.equal(s.inquiries.length, before + 1);
  assert.equal(s.inquiries.at(-1)!.source?.channel, "web-form");
  assert.ok(!s.inquiries.at(-1)!.raw.includes("@"), "no email address copied");
  const r2 = await fileSiteLeads(s, form, []); assert.deepEqual(r2, { filed: 0, noPhone: 0 }, "second sync files nothing");
  assert.equal(siteData(s).seen!.length, 2);
  assert.match(formText({ ...form[0], email: "a@b.c" }), /Email given on the form\./);
});

test("topics skip what the site already covers", () => {
  const s = structuredClone(load()) as Store; s.platform = {};
  const t = topics(s, ["How to check a shipment of coconut shisha charcoal on arrival"]);
  assert.ok(!t.some((x) => overlap(x, "How to check a shipment of coconut shisha charcoal on arrival") >= 0.5));
  assert.ok(t.length > 3);
});

const aiCfg = { baseUrl: "http://model.test/v1", apiKey: "", model: "m", reviewModel: "m", priceInPerM: 0, priceOutPerM: 0, timeoutMs: 1000, roles: {} } as AiConfig;
const para = "<p>" + "Coconut shell briquettes are pressed into long hexagonal sticks with a hole in the middle so air moves through them. ".repeat(6) + "</p>";
const article = (extra = "") => JSON.stringify({ text: "", title: "Why the hole matters", slug: "Why the Hole Matters!", metaDescription: "Shape and airflow — explained", body: `<h2>Shape</h2>${para.repeat(5)}${extra}` });

test("article drafts: rules applied, prices refused, no model means no article", async () => {
  const s = structuredClone(load()) as Store;
  const ok = await writeArticle(s, "shape", { cfg: aiCfg, transport: async () => ({ text: article() }) });
  assert.ok(ok.ok); if (ok.ok) { assert.equal(ok.a.slug, "why-the-hole-matters"); assert.ok(!/[—–]/.test(ok.a.metaDescription)); }
  const priced = await writeArticle(s, "shape", { cfg: aiCfg, transport: async () => ({ text: article("<p>Only USD 900 per ton FOB.</p>") }) });
  assert.equal(priced.ok, false); if (!priced.ok) assert.match(priced.why, /prices/);
  const none = await writeArticle(s, "shape", { cfg: null });
  assert.equal(none.ok, false); if (!none.ok) assert.match(none.why, /No writing model/);
});

test("an approved draft is posted: cover, article as draft, then the site's Translate & Publish; a taken slug gets a number", async () => {
  forgetSiteLogin(); const s = structuredClone(load()) as Store; s.platform = {}; s.proposals = [];
  const w = await writeArticle(s, "shape", { cfg: aiCfg, transport: async () => ({ text: article() }) }); assert.ok(w.ok); if (!w.ok) return;
  const d = proposeDraft(s, "shape", w);
  assert.equal(s.proposals.at(-1)!.action.type, "publish_content"); assert.equal((s.proposals.at(-1)!.action.data as { blogDraftId: string }).blogDraftId, d.id);
  let created: any = null, translated = "";
  const fake = fakeSite({ "POST login": () => ({ json: { idToken: "T" } }), "POST /api/admin/upload": (b) => (assert.match(b.dataUrl, /^data:image\/jpeg;base64,/), { json: { url: "https://img/c.jpg" } }),
    "GET /api/admin/articles": () => ({ json: { articles: [{ id: "a0", slug: "why-the-hole-matters", translations: {} }] } }),
    "POST /api/admin/articles": (b) => ((created = b), { json: { id: "A1" } }), "POST /api/admin/articles/A1/translate": (b) => ((translated = b.mode), { json: { ok: true } }) });
  const r = await postDraft(site(cfg, fake.f), cfg.url, d, { dataUrl: "data:image/jpeg;base64,AAAA", name: "c.jpg" });
  assert.equal(r.url, "https://site.test/blog/why-the-hole-matters-2");
  assert.equal(created.en.status, "draft"); assert.deepEqual(created.featuredImages, ["https://img/c.jpg"]); assert.equal(translated, "publishAll");
});
