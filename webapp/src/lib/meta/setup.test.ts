/** The whole command as the owner runs it, against a pretend Meta: token, secret, Enter. No network, no real data file. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), "kcmas-meta-")), TOKEN = "EAA" + "x".repeat(120), SECRET = "0123456789abcdef".repeat(2);
const fake = path.join(DIR, "pretend.mjs"); fs.writeFileSync(fake, `const J = (o, status = 200) => new Response(typeof o === "string" ? o : JSON.stringify(o), { status });
globalThis.fetch = async (u) => { const { pathname: p, host } = new URL(String(u));
  if (process.env.CLOSED) { if (host === "github.com") return J("", 301); throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ETIMEDOUT" } }); }
  if (host === "ops.example.com") return J("Not found", 404);
  if (p.endsWith("/me/accounts")) return J({ data: [{ id: "77", name: "Test Page", tasks: process.env.NO_POST ? ["ANALYZE"] : ["CREATE_CONTENT"], instagram_business_account: { id: "88", username: "testpage" } }] });
  if (p.endsWith("/debug_token")) return J({ data: { scopes: ["pages_show_list", "pages_read_engagement", "pages_manage_posts", "instagram_basic", "instagram_content_publish", "instagram_manage_insights", "ads_read"], expires_at: 0 } });
  if (p.endsWith("/me/adaccounts")) return J({ data: [{ id: "act_1", name: "Ads", currency: "IDR", amount_spent: "0" }] }); return J({ error: { message: "unknown " + p } }, 400); };`);
function run(name: string, input: string, env: Record<string, string> = {}, more = "") {
  const d = path.join(DIR, name); fs.mkdirSync(d); const file = path.join(d, ".env"), data = path.join(d, "here", "store.json"); fs.writeFileSync(file, `APP_PASSWORD=keep-me\nDATA_FILE=${data}\nMETA_TOKEN=\n${more}`);
  const e: NodeJS.ProcessEnv = { ...process.env, ENV_FILE: file, KCMAS_TEST_MAC: "1", KCMAS_LAUNCHCTL: "/bin/false", ...env }; delete e.DATA_FILE; delete e.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, ["--import", "tsx", "--import", fake, "scripts/meta-setup.ts"], { cwd: process.cwd(), env: e, input, encoding: "utf8", timeout: 60_000 });
  return { out: r.stdout + r.stderr, code: r.status, env: fs.readFileSync(file, "utf8"), cfg: fs.existsSync(data) ? JSON.parse(fs.readFileSync(data, "utf8")).settings.content : undefined };
}
test("meta:setup: one command connects, switches Facebook and Instagram on and starts KCMAS again; the keys are never shown", () => {
  const r = run("yes", `${TOKEN}\n${SECRET}\nhttps://ops.example.com\n\n`); assert.equal(r.code, 0, r.out); assert.ok(!r.out.includes(TOKEN) && !r.out.includes(SECRET));
  assert.match(r.out, /ok {5}Facebook Page: Test Page/); assert.match(r.out, /Each post still waits for your OK/); assert.match(r.out, /ok {5}KCMAS posts to Facebook and Instagram by itself, after your OK/); assert.match(r.out, /KCMAS does not start by itself on this Mac/, "the restart was tried");
  for (const l of [`META_TOKEN=${TOKEN}`, "META_PAGE_ID=77", "PUBLIC_BASE_URL=https://ops.example.com", "APP_PASSWORD=keep-me"]) assert.ok(r.env.includes(l), l);
  assert.ok(r.cfg.autoPost.includes("ig-reel") && r.cfg.autoPost.includes("fb-feed") && !r.cfg.autoPost.includes("yt-short")); assert.ok(!r.cfg.autopilot, "the OK for each post stays with the owner");
});
test("meta:setup: with n, or without an answer, it is connected but nothing is switched on; with a missing permission it does not even ask", () => {
  for (const [name, end] of [["no", "n\n"], ["silent", ""]]) { const r = run(name, `${TOKEN}\n${SECRET}\nhttps://ops.example.com\n${end}`); assert.equal(r.code, 0, r.out); assert.match(r.out, /Not switched on/); assert.ok(r.env.includes("META_PAGE_ID=77")); assert.ok(!r.cfg?.autoPost?.length); assert.ok(!/Nothing was changed/.test(r.out)); }
  const r = run("poor", `${TOKEN}\n${SECRET}\nhttps://ops.example.com\n\n`, { NO_POST: "1" }); assert.equal(r.code, 1); assert.match(r.out, /FIX .*not post on it/); assert.ok(!/by itself\?/.test(r.out)); assert.equal(r.cfg, undefined);
  const w = run("wrong", `${TOKEN}\n${SECRET}\nhttps://ops.example.com\n\n`, {}, "PUBLIC_BASE_URL=http://localhost:3000\n"); assert.equal(w.code, 0, w.out); assert.ok(w.env.includes("PUBLIC_BASE_URL=https://ops.example.com"), "a saved address Meta cannot reach is asked for again");
  const k = run("saved", `${TOKEN}\n${SECRET}\n\n`, {}, "PUBLIC_BASE_URL=https://ops.example.com/\n"); assert.equal(k.code, 0, k.out); assert.ok(!/Address of KCMAS/.test(k.out)); assert.ok(k.cfg.autoPost.length > 3);
});
test("meta:setup: on a network that blocks Facebook it says so, and changes nothing", () => {
  const r = run("closed", `${TOKEN}\n${SECRET}\n`, { CLOSED: "1" }); assert.equal(r.code, 1); assert.match(r.out, /FIX .*internet works, but this network does not let your Mac reach Facebook \(ETIMEDOUT\).*hotspot/); assert.match(r.out, /Nothing was changed/); assert.ok(r.env.endsWith("META_TOKEN=\n"));
});
