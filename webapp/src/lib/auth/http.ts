/** The four steps behind the login page: sign in, forgot password, stay signed in, sign out. The route files under app/api/auth only pass on to these. */
import { audit, transact } from "../store";
import { forgive, hit, waitWords } from "./limit";
import { authSetup, cookieOf, DAY, EMERGENCY, HOUR, isHttps, now, readSession, REFRESH, safeNext, samePassword, seal, SESSION, setCookie, sign, unseal, visitor, type Renewal } from "./session";
import { renew, sendReset, signIn } from "./website";

const WINDOW = 15 * 60, KEY_HOURS = 12, KEEP = 30 * DAY, GRACE = DAY;
const mask = (e: string) => e.replace(/^(.)[^@]*(@.*)?$/, "$1***$2").slice(0, 80);
/** The audit log is kept for ever and is chained, so a stranger must not be able to fill it: at most 30 lines about failed logins an hour. */
const note = (event: string, detail: string, actor = "login") => { if (event !== "login.ok" && hit("audit", 30, HOUR)) return; try { transact((s) => audit(s, actor, event, detail)); } catch { /* the login must work without the log */ } };

interface Form { [k: string]: unknown }
/** Reads at most 8 KB: everybody can reach these addresses, so nobody may fill the memory with a huge one. */
async function small(req: Request, max = 8192): Promise<string> {
  const r = req.body?.getReader(); if (!r) return ""; const parts: Uint8Array[] = []; let n = 0;
  for (;;) { const { done, value } = await r.read(); if (done) break; n += value.byteLength; if (n > max) { await r.cancel().catch(() => undefined); return ""; } parts.push(value); } return Buffer.concat(parts).toString("utf8");
}
/** The page sends JSON. A browser without scripts, or a very fast click, sends the form itself: that works too and is answered with a redirect. */
async function read(req: Request): Promise<{ b: Form; plain: boolean }> {
  const type = req.headers.get("content-type") ?? "", text = await small(req);
  if (type.includes("application/x-www-form-urlencoded")) return { b: Object.fromEntries(new URLSearchParams(text)), plain: true };
  try { const b = JSON.parse(text); return { b: b && typeof b === "object" ? b : {}, plain: false }; } catch { return { b: {}, plain: false }; }
}
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
function answer(status: number, body: object, cookies: string[] = [], to?: string): Response {
  const h = new Headers({ "cache-control": "no-store" }); for (const c of cookies) h.append("set-cookie", c);
  if (to) { h.set("location", to); return new Response(null, { status: 303, headers: h }); }
  h.set("content-type", "application/json"); return new Response(JSON.stringify(body), { status, headers: h });
}
const cleared = (https: boolean) => [setCookie(SESSION, "", { path: "/", https, maxAge: 0 }), setCookie(REFRESH, "", { path: "/api/auth", https, maxAge: 0 })];
async function signedIn(secret: string, https: boolean, r: Renewal): Promise<string[]> {
  const t = now(), maxAge = r.k ? KEEP : undefined;
  return [setCookie(SESSION, await sign({ u: r.e, r: "admin", i: t, x: t + HOUR }, secret), { path: "/", https, maxAge }), setCookie(REFRESH, await seal(r, secret), { path: "/api/auth", https, maxAge })];
}

export async function login(req: Request): Promise<Response> {
  const set = authSetup(process.env), https = isHttps(req.headers), { b, plain } = await read(req), next = safeNext(b.next), ip = visitor(req.headers);
  const no = (status: number, error: string, view = "") => answer(status, { error }, [], plain ? `/login?${new URLSearchParams({ ...(view ? { view } : {}), error: error.slice(0, 300), ...(next === "/" ? {} : { next }) })}` : undefined);
  if (!set.on) return no(409, "No password is set in webapp/.env yet.");
  const password = str(b.password, 500), email = str(b.email, 200).trim().toLowerCase(), emergency = b.way === "key" || !set.website;
  if (!password) return no(400, "Type your password.", emergency ? "key" : "");

  if (emergency) {
    if (!set.password) return no(400, "There is no emergency password in webapp/.env.", "key");
    const wait = hit(`key:${ip}`, 6, WINDOW) || hit("key:all", 120, WINDOW); if (wait) return no(429, `Too many tries. Wait ${waitWords(wait)}.`, "key");
    if (!(await samePassword(password.trim(), set.password))) { note("login.failed", `wrong ${EMERGENCY}`); return no(401, "Wrong password.", "key"); }
    forgive(`key:${ip}`); note("login.ok", `signed in with the ${EMERGENCY}`, "owner"); const t = now();
    return answer(200, { ok: true, next }, [...cleared(https).slice(1), setCookie(SESSION, await sign({ u: "", r: "key", i: t, x: t + KEY_HOURS * HOUR }, set.secret), { path: "/", https })], plain ? next : undefined);
  }

  if (!/^\S+@\S+\.\S+$/.test(email)) return no(400, "Type your whole e-mail address.");
  const mine = `login:${ip}:${email}`, wait = hit(mine, 6, WINDOW) || hit(`login:${ip}`, 20, WINDOW) || hit(`login:${email}`, 30, WINDOW);
  if (wait) return no(429, `Too many tries. Wait ${waitWords(wait)}, or set a new password with "Forgot password?".`);
  const r = await signIn(set.website!, email, password);
  if (!r.ok) {
    if (r.why === "wrong" || r.why === "many") note("login.failed", `wrong password for ${mask(email)}`); else if (r.why === "refused") note("login.refused", `${mask(email)}: ${r.message}`); else note("login.problem", `${r.message}${r.detail ? ` (${r.detail.slice(0, 160)})` : ""}`);
    return no(r.why === "wrong" ? 401 : r.why === "many" ? 429 : r.why === "email" ? 400 : r.why === "refused" || r.why === "off" ? 403 : 502, r.message);
  }
  forgive(mine); note("login.ok", "signed in with the krakacoal.com account", `owner (${r.email})`); const t = now();
  return answer(200, { ok: true, next }, await signedIn(set.secret, https, { t: r.renewal, e: r.email, k: b.keep === true || b.keep === "on", s: t, c: t }), plain ? next : undefined);
}

export async function forgot(req: Request): Promise<Response> {
  const set = authSetup(process.env), { b, plain } = await read(req), email = str(b.email, 200).trim().toLowerCase(), ip = visitor(req.headers);
  const out = (status: number, body: { ok?: true; error?: string }) => answer(status, body, [], plain ? `/login?${new URLSearchParams(body.ok ? { view: "sent" } : { view: "forgot", error: body.error ?? "" })}` : undefined);
  if (!set.website) return out(409, { error: "KCMAS is not connected to the website's accounts, so there is no password to send. The app password is in webapp/.env." });
  if (!/^\S+@\S+\.\S+$/.test(email)) return out(400, { error: "Type your whole e-mail address." });
  const wait = hit(`forgot:${email}`, 3, WINDOW) || hit(`forgot:${ip}`, 6, WINDOW) || hit("forgot:all", 30, HOUR); if (wait) return out(429, { error: `Too many requests. Wait ${waitWords(wait)}, and look in your spam folder first.` });
  const r = await sendReset(set.website, email); if (!r.ok) { note("login.problem", `${r.message}${r.detail ? ` (${r.detail.slice(0, 160)})` : ""}`); return out(r.why === "many" ? 429 : r.why === "email" ? 400 : 502, { error: r.message }); }
  note("login.reset", `a new password was asked for ${mask(email)}`); return out(200, { ok: true });
}

export const logout = async (req: Request): Promise<Response> => { const https = isHttps(req.headers); return answer(200, { ok: true }, cleared(https), (req.headers.get("content-type") ?? "").includes("form") ? "/login?out=1" : undefined); };

type Stay = { ok: true; cookies: string[] } | { ok: false; error: string };
/** A session lasts an hour. Within that hour this asks the website again whether the person is still an Admin, so taking someone off the website, or a new
 *  password, closes KCMAS for them within the hour. When the website does not answer, the session goes on for at most a day after the last good answer. */
async function stay(req: Request): Promise<Stay> {
  const set = authSetup(process.env), h = req.headers, https = isHttps(h), t = now(); if (!set.on) return { ok: true, cookies: [] };
  const s = await readSession(cookieOf(h, SESSION), set.secret, t);
  if (s?.r === "key") return s.expired ? { ok: false, error: "Your sign-in has ended. Sign in again." } : { ok: true, cookies: [] };
  if (s && !s.expired && s.x - t > HOUR * 0.7) return { ok: true, cookies: [] };
  const r = await unseal(cookieOf(h, REFRESH), set.secret);
  if (!r || !set.website || t - r.s > (r.k ? KEEP : KEY_HOURS * HOUR)) return s && !s.expired ? { ok: true, cookies: [] } : { ok: false, error: "Your sign-in has ended. Sign in again." };
  const n = await renew(set.website, r.t);
  if (n.ok) return { ok: true, cookies: await signedIn(set.secret, https, { ...r, t: n.renewal, e: n.email || r.e, c: t }) };
  if (n.why === "off" || n.why === "refused") { note("login.ended", `${mask(r.e)}: ${n.message}`); return { ok: false, error: n.message }; }
  return t - r.c < GRACE ? { ok: true, cookies: await signedIn(set.secret, https, r) } : { ok: false, error: `krakacoal.com has not answered for a day, so your sign-in has ended. Sign in again, or use the ${EMERGENCY}.` };
}
/** Asked by the open page every few minutes. */
export async function renewPing(req: Request): Promise<Response> { const r = await stay(req); return r.ok ? answer(200, { ok: true }, r.cookies) : answer(401, { error: r.error }, cleared(isHttps(req.headers))); }
/** Visited on the way to a page when the hour is over: renews and goes on, or shows the login page. */
export async function renewVisit(req: Request): Promise<Response> {
  const next = safeNext(new URL(req.url).searchParams.get("next")), r = await stay(req);
  return r.ok ? answer(303, {}, r.cookies, next) : answer(303, {}, cleared(isHttps(req.headers)), `/login?${new URLSearchParams({ note: r.error, ...(next === "/" ? {} : { next }) })}`);
}
