/** Sign-in for KCMAS: who may open it, and how a signed-in browser proves it. The middleware (edge) and the API routes both use this file, so it
 *  uses only Web Crypto and imports nothing.
 *
 *  The login is on when webapp/.env has APP_PASSWORD. That password opens the app by itself; with SITE_URL and SITE_FIREBASE_API_KEY set too, the
 *  people who are Admin on krakacoal.com sign in with their own e-mail and password, and APP_PASSWORD becomes the emergency password.
 *  Without a login KCMAS answers only on the computer it runs on. */
export type Env = Record<string, string | undefined>;
export interface Website { url: string; apiKey: string; identity: string; token: string }
export interface AuthSetup { on: boolean; website: Website | null; password: string; secret: string }

const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
export function authSetup(env: Env): AuthSetup {
  const password = env.APP_PASSWORD?.trim() ?? "", secret = env.AUTH_SECRET?.trim() || password, url = env.SITE_URL?.trim().replace(/\/+$/, ""), apiKey = env.SITE_FIREBASE_API_KEY?.trim();
  // the Firebase emulator, for tests: accepted on this computer only, so a wrong value can never send a password somewhere else
  const emu = env.FIREBASE_AUTH_EMULATOR_HOST?.trim(), base = emu && LOOPBACK.test(emu) ? `http://${emu}/` : "https://";
  const safe = !!url && (/^https:\/\/[^/]/.test(url) || (/^http:\/\//.test(url) && LOOPBACK.test(url.slice(7).split("/")[0])));   // never over an open line
  const website = secret && safe && url && apiKey ? { url, apiKey, identity: `${base}identitytoolkit.googleapis.com/v1`, token: `${base}securetoken.googleapis.com/v1/token` } : null;
  return { on: !!(password || website), website, password, secret };
}

/** True when the request was made on this computer and did not come through a tunnel. */
export const isLocal = (h: Headers) => LOOPBACK.test(h.get("host") ?? "") && !["cf-ray", "cf-connecting-ip", "forwarded", "x-real-ip"].some((k) => h.has(k));
/** The visitor's address, for counting wrong tries. Cloudflare sets the first one. */
export const visitor = (h: Headers) => (h.get("cf-connecting-ip") ?? h.get("x-forwarded-for")?.split(",")[0] ?? "local").trim().slice(0, 64) || "local";
export const isHttps = (h: Headers) => (h.get("x-forwarded-proto") ?? "").split(",")[0].trim() === "https";
/** A change (POST and the like) must come from KCMAS itself. krakacoal.com counts as "same-site" with ops.krakacoal.com, so the cookie rule alone is
 *  not enough. Programs without a browser send neither header and still need a session. */
export function fromElsewhere(method: string, h: Headers): boolean {
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return false;
  const site = h.get("sec-fetch-site"); if (site) return site !== "same-origin" && site !== "none";
  const origin = h.get("origin"); if (!origin) return false;
  try { return new URL(origin).host !== h.get("host"); } catch { return true; }
}

/* ---------- where to go after signing in: only a page of this app ---------- */
export function safeNext(v: unknown): string {
  if (typeof v !== "string" || v.length > 1000 || !v.startsWith("/") || /[\\\u0000-\u001f]/.test(v)) return "/";
  try { const u = new URL(v, "http://app.invalid"); return u.host === "app.invalid" && !u.pathname.startsWith("//") && !/^\/(api|login|_next)(\/|$)/.test(u.pathname) ? u.pathname + u.search + u.hash : "/"; } catch { return "/"; }
}

/* ---------- keys ---------- */
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (b: Uint8Array) => { let s = ""; for (const x of b) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
let cache: { secret: string; keys: Promise<{ sign: CryptoKey; seal: CryptoKey }> } | null = null;
/** Two keys from one secret. Slow on purpose (once per start), so a copied cookie does not help to guess a short password. */
function keysFor(secret: string) {
  if (cache?.secret === secret) return cache.keys;
  const keys = (async () => {
    const base = await crypto.subtle.importKey("raw", enc.encode(secret), "PBKDF2", false, ["deriveBits"]);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode("kcmas-session-v1"), iterations: 210_000 }, base, 512));
    return { sign: await crypto.subtle.importKey("raw", bits.slice(0, 32), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]), seal: await crypto.subtle.importKey("raw", bits.slice(32), "AES-GCM", false, ["encrypt", "decrypt"]) };
  })();
  cache = { secret, keys }; return keys;
}
/** Compares without telling, by its speed, how much of the password was right. */
export async function samePassword(given: string, wanted: string): Promise<boolean> {
  if (!wanted || !given) return false;
  const k = await crypto.subtle.importKey("raw", crypto.getRandomValues(new Uint8Array(32)), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  return crypto.subtle.verify("HMAC", k, await crypto.subtle.sign("HMAC", k, enc.encode(wanted)), enc.encode(given));
}

/* ---------- the session cookie: signed, readable for an hour ---------- */
export const SESSION = "kc_session", REFRESH = "kc_refresh", HOUR = 3600, DAY = 24 * HOUR;
/** u: e-mail (empty for the emergency password), r: how they signed in, i and x: made at and ends at, in seconds. */
export interface Session { u: string; r: "admin" | "key"; i: number; x: number }
export const now = () => Math.floor(Date.now() / 1000);
export async function sign(s: Session, secret: string): Promise<string> {
  const body = b64(enc.encode(JSON.stringify(s))), k = await keysFor(secret);
  return `v1.${body}.${b64(new Uint8Array(await crypto.subtle.sign("HMAC", k.sign, enc.encode(`v1.${body}`))))}`;
}
export async function readSession(value: string | undefined, secret: string, at = now()): Promise<(Session & { expired: boolean }) | null> {
  const [v, body, mac, more] = (value ?? "").split("."); if (v !== "v1" || !body || !mac || more !== undefined || !secret) return null;
  try {
    const k = await keysFor(secret); if (!(await crypto.subtle.verify("HMAC", k.sign, unb64(mac), enc.encode(`v1.${body}`)))) return null;
    const s = JSON.parse(dec.decode(unb64(body))) as Session; if (typeof s.x !== "number" || (s.r !== "admin" && s.r !== "key")) return null;
    return { ...s, expired: s.x <= at };
  } catch { return null; }
}

/* ---------- the second cookie: the website login's renewal token, encrypted, sent only to /api/auth ---------- */
/** t: renewal token, e: e-mail, k: keep signed in, s: signed in at, c: last time the website confirmed the person. */
export interface Renewal { t: string; e: string; k: boolean; s: number; c: number }
export async function seal(r: Renewal, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12)), k = await keysFor(secret), out = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k.seal, enc.encode(JSON.stringify(r))));
  return `${b64(iv)}.${b64(out)}`;
}
export async function unseal(value: string | undefined, secret: string): Promise<Renewal | null> {
  const [iv, body, more] = (value ?? "").split("."); if (!iv || !body || more !== undefined || !secret) return null;
  try { const k = await keysFor(secret), r = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, k.seal, unb64(body)))) as Renewal; return typeof r.t === "string" && typeof r.c === "number" ? r : null; } catch { return null; }
}

export const cookieOf = (h: Headers, name: string) => h.get("cookie")?.split(/;\s*/).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);
export const setCookie = (name: string, value: string, o: { path: string; https: boolean; maxAge?: number }) => `${name}=${value}; Path=${o.path}; HttpOnly; SameSite=Lax${o.https ? "; Secure" : ""}${o.maxAge === undefined ? "" : `; Max-Age=${o.maxAge}`}`;

/** Who is asking, for the audit log: the middleware writes this header itself and drops any that a visitor sends. */
export const USER = "x-kc-user", BARE = "x-kc-bare", EMERGENCY = "emergency password";
export const userOf = (h: Headers) => { try { return decodeURIComponent(h.get(USER) ?? ""); } catch { return ""; } };
export const actorOf = (h: Headers) => { const u = userOf(h); return u ? `owner (${u})` : "owner"; };
