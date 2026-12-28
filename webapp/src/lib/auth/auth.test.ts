import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { actorOf, authSetup, fromElsewhere, isLocal, now, readSession, safeNext, samePassword, seal, sign, unseal, HOUR, DAY } from "./session";
import { forgetTries, hit } from "./limit";

process.env.DATA_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "kc-auth-")), "store.json");
const SECRET = "a-long-emergency-password";

/* A stand-in for Google's sign-in service and for krakacoal.com on this computer. */
const people: Record<string, { pw: string; role: string | null; off?: boolean }> = {}; let siteDown = false, asked: string[] = [];
const srv = http.createServer((q, r) => { let b = ""; q.on("data", (d) => (b += d)); q.on("end", () => {
  const u = new URL(q.url!, "http://x"), out = (c: number, j: unknown) => { r.writeHead(c, { "content-type": "application/json" }); r.end(JSON.stringify(j)); }, err = (m: string) => out(400, { error: { message: m } }); asked.push(u.pathname.split("/").pop()!);
  if (u.pathname.endsWith("signInWithPassword")) { const j = JSON.parse(b), x = people[j.email]; return !x || x.pw !== j.password ? err("INVALID_LOGIN_CREDENTIALS") : x.off ? err("USER_DISABLED") : out(200, { idToken: j.email, refreshToken: `${j.email}|${x.pw}` }); }
  if (u.pathname.endsWith("sendOobCode")) return people[JSON.parse(b).email] ? out(200, {}) : err("EMAIL_NOT_FOUND");
  if (u.pathname.endsWith("/token")) { const [e, pw] = (new URLSearchParams(b).get("refresh_token") ?? "").split("|"); return people[e]?.pw === pw && !people[e].off ? out(200, { id_token: e, refresh_token: `${e}|${pw}` }) : err("TOKEN_EXPIRED"); }
  if (siteDown) return out(503, {}); const x = people[(q.headers.authorization ?? "").slice(7)]; return !x ? out(401, { error: "Missing token" }) : x.role ? out(200, { email: (q.headers.authorization ?? "").slice(7), role: x.role }) : out(403, { error: "Not an admin" });
}); });
before(async () => { await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r)); });
after(() => { srv.close(); srv.closeAllConnections(); });
beforeEach(() => {
  forgetTries(); siteDown = false; asked = []; const host = `127.0.0.1:${(srv.address() as { port: number }).port}`;
  Object.assign(process.env, { APP_PASSWORD: SECRET, SITE_URL: `http://${host}`, SITE_FIREBASE_API_KEY: "k", FIREBASE_AUTH_EMULATOR_HOST: host }); delete process.env.AUTH_SECRET;
  Object.assign(people, { "boss@test.example": { pw: "pw-boss", role: "admin" }, "ed@test.example": { pw: "pw-ed", role: "editor" }, "no@test.example": { pw: "pw-no", role: null }, "off@test.example": { pw: "pw-off", role: "admin", off: true } });
});

const post = (p: string, body: unknown, h: Record<string, string> = {}) => new Request(`https://ops.test${p}`, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-proto": "https", ...h }, body: JSON.stringify(body) });
const jar = (r: Response) => r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
const http_ = () => import("./http"), gate = async (url: string, h: Record<string, string> = {}, method = "GET") => (await import("../../middleware")).middleware(new NextRequest(url, { method, headers: { host: new URL(url).host, ...h } }));
const passed = (r: Response) => r.headers.get("x-middleware-next") === "1", seen = (r: Response, k: string) => r.headers.get(`x-middleware-request-${k}`);

test("a session is signed: a changed, foreign or old one does not count", async () => {
  const t = now(), v = await sign({ u: "boss@test.example", r: "admin", i: t, x: t + 60 }, SECRET);
  assert.equal((await readSession(v, SECRET))?.u, "boss@test.example"); assert.equal((await readSession(v, SECRET))?.expired, false); assert.equal((await readSession(v, SECRET, t + 61))?.expired, true);
  assert.equal(await readSession(v, "another password"), null, "a new APP_PASSWORD signs everybody out");
  const [a, b, c] = v.split("."), forged = Buffer.from(JSON.stringify({ u: "x", r: "admin", i: t, x: t + 9e9 })).toString("base64url");
  for (const bad of [undefined, "", "v1", `${a}.${forged}.${c}`, `${a}.${b}.${c.slice(0, -2)}AA`, `${a}.${b}.`, `${v}.x`, `v2.${b}.${c}`]) assert.equal(await readSession(bad, SECRET), null, String(bad));
  assert.equal(await readSession(v, ""), null);
  const s = await seal({ t: "renewal-token", e: "a@b.c", k: true, s: t, c: t }, SECRET); assert.ok(!Buffer.from(s.split(".")[1], "base64url").toString("latin1").includes("renewal-token")); assert.equal((await unseal(s, SECRET))?.t, "renewal-token"); assert.equal(await unseal(s, "other"), null); assert.equal(await unseal(v, SECRET), null);
  assert.equal(await samePassword("abc", "abc"), true); assert.equal(await samePassword("abd", "abc"), false); assert.equal(await samePassword("", ""), false);
});

test("after signing in you only ever land on a page of this app", () => {
  for (const ok of ["/", "/orders", "/customers?q=a%20b", "/content#day"]) assert.equal(safeNext(ok), ok);
  for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "/\t/evil.example", "javascript:alert(1)", "/login?next=/", "/api/auth/logout", "/_next/x", "", undefined, ["/x"], "/.//evil.example"]) assert.equal(safeNext(bad), "/", String(bad));
});

test("what turns the login on", () => {
  assert.equal(authSetup({}).on, false); assert.equal(authSetup({ SITE_URL: "https://krakacoal.com", SITE_FIREBASE_API_KEY: "k" }).on, false, "the website accounts need APP_PASSWORD or AUTH_SECRET to sign sessions");
  assert.deepEqual([authSetup({ APP_PASSWORD: "x" }).on, authSetup({ APP_PASSWORD: "x" }).website], [true, null]);
  const w = authSetup({ APP_PASSWORD: "x", SITE_URL: "https://krakacoal.com/", SITE_FIREBASE_API_KEY: "k", FIREBASE_AUTH_EMULATOR_HOST: "evil.example:80" }).website!; assert.equal(w.url, "https://krakacoal.com"); assert.ok(w.identity.startsWith("https://identitytoolkit.googleapis.com/"), "only a stand-in on this computer is accepted");
  assert.equal(authSetup({ APP_PASSWORD: "x", SITE_URL: "http://krakacoal.com", SITE_FIREBASE_API_KEY: "k" }).website, null, "never over an open line"); assert.equal(authSetup({ AUTH_SECRET: "x" }).on, false);
});

test("an Admin of the website gets in; the password is not kept anywhere", async () => {
  const { login } = await http_(), r = await login(post("/api/auth/login", { email: " Boss@test.example ", password: "pw-boss", next: "/orders", keep: true })), c = r.headers.getSetCookie();
  assert.equal(r.status, 200); assert.equal((await r.json()).next, "/orders"); assert.equal(c.length, 2); for (const x of c) assert.match(x, /HttpOnly; SameSite=Lax; Secure; Max-Age=2592000/); assert.match(c[1], /^kc_refresh=.*Path=\/api\/auth;/);
  const g = await gate("https://ops.test/orders", { cookie: jar(r) }); assert.ok(passed(g)); assert.equal(seen(g, "x-kc-user"), "boss%40test.example");
  assert.equal(actorOf(new Headers({ "x-kc-user": "boss%40test.example" })), "owner (boss@test.example)"); assert.equal(actorOf(new Headers()), "owner");
  const short = await login(post("/api/auth/login", { email: "boss@test.example", password: "pw-boss" })); assert.ok(short.headers.getSetCookie().every((x) => !/Max-Age/.test(x)), "without the tick the browser forgets it when closed");
  const all = fs.readFileSync(process.env.DATA_FILE!, "utf8"); assert.ok(!all.includes("pw-boss")); assert.match(all, /login\.ok/);
});

test("an approval in the app is recorded with the person's name", async () => {
  const { propose, transact, load } = await import("../store"), { POST } = await import("../../app/api/proposals/[id]/route");
  const p = transact((s) => propose(s, { agent: "Follow-up agent", title: "t", detail: "hello", action: { type: "follow_up", data: { text: "hello" } } } as unknown as Parameters<typeof propose>[1]));
  const r = await POST(post(`/api/proposals/${p.id}`, { decision: "approved" }, { "x-kc-user": "boss%40test.example" }), { params: Promise.resolve({ id: p.id }) }); assert.equal(r.status, 200, JSON.stringify(await r.clone().json()));
  assert.ok(load().audit.some((a) => a.event === "proposal.approved" && a.actor === "owner (boss@test.example)"));
});

test("everybody else stays out, with a reason they can use", async () => {
  const { login } = await http_(), go = async (b: object) => { const r = await login(post("/api/auth/login", b)); return [r.status, (await r.json()).error, r.headers.getSetCookie().length] as const; };
  assert.deepEqual(await go({ email: "boss@test.example", password: "nope" }), [401, "Wrong e-mail or password.", 0]); assert.deepEqual(await go({ email: "nobody@test.example", password: "nope" }), [401, "Wrong e-mail or password.", 0]);
  let r = await go({ email: "ed@test.example", password: "pw-ed" }); assert.equal(r[0], 403); assert.match(r[1], /Editor/); r = await go({ email: "no@test.example", password: "pw-no" }); assert.equal(r[0], 403); assert.match(r[1], /not an Admin/);
  r = await go({ email: "off@test.example", password: "pw-off" }); assert.equal(r[0], 403); assert.match(r[1], /switched off/); siteDown = true; r = await go({ email: "boss@test.example", password: "pw-boss" }); assert.equal(r[0], 502); assert.match(r[1], /did not answer.*emergency password/);
  assert.equal((await go({ email: "boss@test.example", password: "pw-boss", pad: "x".repeat(9000) }))[0], 400, "a huge request is not read"); assert.equal((await gate("https://ops.test/api/auth/login", { "content-length": "9000000" }, "POST")).status, 413);
  assert.equal((await go({ email: "boss", password: "x" }))[0], 400); assert.equal((await go({}))[0], 400);
  const all = fs.readFileSync(process.env.DATA_FILE!, "utf8"); assert.ok(!all.includes("nobody@test.example"), "a typed address is masked in the audit log"); assert.match(all, /n\*\*\*@test\.example/);
});

test("the emergency password works when the website does not", async () => {
  siteDown = true; const { login, renewPing } = await http_(), r = await login(post("/api/auth/login", { way: "key", password: SECRET })); assert.equal(r.status, 200); assert.deepEqual(asked, [], "nobody else is asked");
  const g = await gate("https://ops.test/", { cookie: jar(r) }); assert.ok(passed(g)); assert.equal(seen(g, "x-kc-user"), "emergency%20password"); assert.equal((await renewPing(post("/api/auth/renew", {}, { cookie: jar(r) }))).headers.getSetCookie().length, 0, "it ends after 12 hours, whatever happens");
  assert.equal((await login(post("/api/auth/login", { way: "key", password: "wrong" }))).status, 401);
  delete process.env.SITE_URL; assert.equal((await login(post("/api/auth/login", { password: SECRET }))).status, 200, "without the website it is simply the password");
});

test("guessing is slowed down, per visitor and per account", async () => {
  const { login } = await http_(), one = (ip: string, email: string, password = "bad") => login(post("/api/auth/login", { email, password }, { "cf-connecting-ip": ip })).then((r) => r.status);
  for (let i = 0; i < 6; i++) assert.equal(await one("1.1.1.1", "boss@test.example"), 401); assert.equal(await one("1.1.1.1", "boss@test.example", "pw-boss"), 429, "also with the right password, so a guess gives nothing away");
  assert.equal(await one("2.2.2.2", "boss@test.example", "pw-boss"), 200, "the owner on another line still gets in"); for (let i = 0; i < 14; i++) await one("1.1.1.1", `x${i}@test.example`); assert.equal(await one("1.1.1.1", "new@test.example"), 429);
  forgetTries(); for (let i = 0; i < 6; i++) await login(post("/api/auth/login", { way: "key", password: "bad" })); assert.equal((await login(post("/api/auth/login", { way: "key", password: SECRET }))).status, 429);
  forgetTries(); assert.equal(hit("a", 1, 60, 1000), 0); assert.equal(hit("a", 1, 60, 2000), 59); assert.equal(hit("a", 1, 60, 61_500), 0);
  const { load } = await import("../store"); assert.ok(load().audit.filter((a) => a.event.startsWith("login.") && a.event !== "login.ok").length <= 60, "a stranger cannot fill the audit log");
});

test("forgot password: the same answer for every address", async () => {
  const { forgot } = await http_(), a = await forgot(post("/api/auth/forgot", { email: "boss@test.example" })), b = await forgot(post("/api/auth/forgot", { email: "nobody@test.example" }));
  assert.deepEqual([a.status, await a.json()], [b.status, await b.json()]); assert.equal(a.status, 200); assert.deepEqual(asked, ["accounts:sendOobCode", "accounts:sendOobCode"]);
  await forgot(post("/api/auth/forgot", { email: "boss@test.example" })); await forgot(post("/api/auth/forgot", { email: "boss@test.example" })); assert.equal((await forgot(post("/api/auth/forgot", { email: "boss@test.example" }))).status, 429);
  delete process.env.SITE_URL; assert.equal((await forgot(post("/api/auth/forgot", { email: "boss@test.example" }))).status, 409);
});

test("the hour is renewed while the person is still an Admin, and not after", async () => {
  const { renewPing, renewVisit } = await http_(), t = now(), old = async (o: object = {}) => `kc_session=${await sign({ u: "boss@test.example", r: "admin", i: t - 2 * HOUR, x: t - HOUR }, SECRET)}; kc_refresh=${await seal({ t: "boss@test.example|pw-boss", e: "boss@test.example", k: true, s: t - DAY, c: t - 2 * HOUR, ...o }, SECRET)}`;
  const visit = (cookie: string, next = "/orders") => renewVisit(new Request(`https://ops.test/api/auth/renew?next=${encodeURIComponent(next)}`, { headers: { cookie } }));
  let r = await visit(await old()); assert.equal(r.status, 303); assert.equal(r.headers.get("location"), "/orders"); assert.ok(passed(await gate("https://ops.test/orders", { cookie: jar(r) }))); assert.equal((await visit(await old(), "//evil.example")).headers.get("location"), "/");
  people["boss@test.example"].role = null; r = await visit(await old()); assert.match(r.headers.get("location")!, /^\/login\?note=/); assert.ok(r.headers.getSetCookie().every((c) => /=;.*Max-Age=0/.test(c)), "taken off the website: out here too");
  people["boss@test.example"].role = "admin"; people["boss@test.example"].pw = "new"; assert.equal((await renewPing(post("/r", {}, { cookie: await old() }))).status, 401, "a new password ends the old sessions"); people["boss@test.example"].pw = "pw-boss";
  siteDown = true; assert.equal((await renewPing(post("/r", {}, { cookie: await old() }))).status, 200, "the website may be away for a while"); assert.equal((await renewPing(post("/r", {}, { cookie: await old({ c: t - DAY - 5 }) }))).status, 401, "but not for more than a day"); siteDown = false;
  assert.equal((await renewPing(post("/r", {}, { cookie: await old({ s: t - 31 * DAY }) }))).status, 401); assert.equal((await renewPing(post("/r", {}, { cookie: await old({ k: false, s: t - 13 * HOUR }) }))).status, 401); assert.equal((await renewPing(post("/r", {}))).status, 401);
  asked = []; const fresh = `kc_session=${await sign({ u: "boss@test.example", r: "admin", i: t, x: t + HOUR }, SECRET)}`; assert.equal((await renewPing(post("/r", {}, { cookie: fresh }))).status, 200); assert.deepEqual(asked, [], "a fresh session asks nobody");
});

test("nothing opens without a session: pages go to the login page, data is refused, no pop-up", async () => {
  let r = await gate("https://ops.test/orders?x=1"); assert.equal(r.status, 307); const to = new URL(r.headers.get("location")!, "https://ops.test"); assert.equal(to.pathname, "/login"); assert.equal(to.searchParams.get("next"), "/orders?x=1");
  r = await gate("https://ops.test/api/sales"); assert.equal(r.status, 401); assert.equal(r.headers.get("www-authenticate"), null); assert.equal((await gate("https://ops.test/", { authorization: `Basic ${btoa(`admin:${SECRET}`)}` })).status, 307, "the old pop-up login is gone");
  assert.equal((await gate("https://ops.test/orders", { "sec-fetch-dest": "empty" })).status, 401); for (const p of ["/api/health", "/api/share?f=x", "/robots.txt", "/login", "/brand/icon.png"]) assert.ok(passed(await gate(`https://ops.test${p}`)), p); assert.ok(passed(await gate("https://ops.test/api/whatsapp/webhook", { "sec-fetch-site": "cross-site" }, "POST")));
  for (const p of ["/api/health/x", "/api/shared", "/login/x", "/api/auth", "/brand"]) assert.ok(!passed(await gate(`https://ops.test${p}`)), p);
  const t = now(), expired = `kc_session=${await sign({ u: "a", r: "admin", i: t - 9, x: t - 1 }, SECRET)}`; assert.match((await gate("https://ops.test/orders", { cookie: expired })).headers.get("location")!, /\/api\/auth\/renew\?next=%2Forders/); assert.equal((await gate("https://ops.test/api/sales", { cookie: expired })).status, 401);
  r = await gate("https://ops.test/api/health", { "x-kc-user": "boss@test.example", "x-kc-bare": "1" }); assert.equal(seen(r, "x-kc-user"), null, "a visitor cannot say who they are");
});

test("another website cannot press buttons here, not even krakacoal.com", async () => {
  const t = now(), cookie = `kc_session=${await sign({ u: "a", r: "admin", i: t, x: t + 99 }, SECRET)}`;
  for (const site of ["cross-site", "same-site"]) assert.equal((await gate("https://ops.test/api/proposals/1", { cookie, "sec-fetch-site": site }, "POST")).status, 403); assert.ok(passed(await gate("https://ops.test/api/proposals/1", { cookie, "sec-fetch-site": "same-origin" }, "POST")));
  assert.equal(fromElsewhere("POST", new Headers({ origin: "https://krakacoal.com", host: "ops.krakacoal.com" })), true); assert.equal(fromElsewhere("POST", new Headers({ origin: "https://ops.krakacoal.com", host: "ops.krakacoal.com" })), false); assert.equal(fromElsewhere("GET", new Headers({ "sec-fetch-site": "cross-site" })), false);
});

test("without a password KCMAS answers only on its own computer", async () => {
  delete process.env.APP_PASSWORD; assert.ok(passed(await gate("http://localhost:3000/orders"))); assert.ok(passed(await gate("http://127.0.0.1:3000/api/sales")));
  assert.equal((await gate("https://ops.krakacoal.com/orders")).status, 307); assert.equal((await gate("https://ops.krakacoal.com/api/sales")).status, 403); assert.equal((await gate("http://localhost:3000/orders", { "cf-ray": "1" })).status, 307, "through the tunnel it is not local"); assert.ok(passed(await gate("https://ops.krakacoal.com/login")));
  assert.equal(isLocal(new Headers({ host: "localhost.evil.example" })), false); assert.equal(isLocal(new Headers({ host: "192.168.1.5:3000" })), false); assert.equal(isLocal(new Headers()), false);
});
