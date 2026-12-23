/** The krakacoal.com accounts, used to sign in to KCMAS. The password goes to Google's sign-in service, exactly as on krakacoal.com/admin, and is never
 *  stored or logged here. The website then says whether that person is an Admin. */
import type { Website } from "./session";

export type Why = "wrong" | "off" | "many" | "email" | "refused" | "setup" | "unreachable";
export type Result<T> = ({ ok: true } & T) | { ok: false; why: Why; message: string; detail?: string };
const no = (why: Why, message: string, detail?: string) => ({ ok: false as const, why, message, detail });
const EMERGENCY_HINT = "If it is urgent, use the emergency password.";

type Reply = { status: number; json: any; location: string | null };
async function ask(url: string, init: RequestInit): Promise<Reply | null> {
  try {
    const r = await fetch(url, { ...init, redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(20_000) });
    let json: unknown = null; try { json = await r.json(); } catch { /* no body, or not JSON */ } return { status: r.status, json, location: r.headers.get("location") };
  } catch { return null; }
}
const post = (body: unknown): RequestInit => ({ method: "POST", headers: { "content-type": "application/json", "x-firebase-locale": "en" }, body: JSON.stringify(body) });

/** Google's error words, in plain ones. */
function explain(r: Reply | null): { ok: false; why: Why; message: string; detail?: string } {
  if (!r) return no("unreachable", `Google's sign-in service did not answer. Check the internet connection of the computer KCMAS runs on. ${EMERGENCY_HINT}`);
  const e = r.json?.error, raw = String(e?.message ?? (typeof e === "string" ? e : "") ?? ""), code = raw.split(/[\s:]/)[0];
  if (/^(INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND|MISSING_PASSWORD)$/.test(code)) return no("wrong", "Wrong e-mail or password.");
  if (/^(INVALID_EMAIL|MISSING_EMAIL)$/.test(code)) return no("email", "That is not a complete e-mail address.");
  if (/^(USER_DISABLED|USER_NOT_FOUND|TOKEN_EXPIRED|INVALID_REFRESH_TOKEN|MISSING_REFRESH_TOKEN|INVALID_GRANT_TYPE)$/.test(code)) return no("off", code === "USER_DISABLED" ? "This account is switched off on the website." : "Your sign-in has ended. Sign in again.");
  if (/TOO_MANY_ATTEMPTS|EXCEED_LIMIT|QUOTA/.test(raw) || r.status === 429) return no("many", "Too many tries for this account. Wait a few minutes, or set a new password.");
  if (/API key not valid|API_KEY_INVALID/i.test(raw + JSON.stringify(e?.details ?? ""))) return no("setup", `KCMAS has a wrong key for the website's accounts. Run "npm run login:setup" on the computer KCMAS runs on. ${EMERGENCY_HINT}`, raw);
  if (/referer|referrer|are blocked/i.test(raw)) return no("setup", `The website's key only accepts calls from the website itself. In Google Cloud, open Credentials, choose the browser key and allow it without a website restriction. ${EMERGENCY_HINT}`, raw);
  if (/OPERATION_NOT_ALLOWED|CONFIGURATION_NOT_FOUND|PASSWORD_LOGIN_DISABLED/.test(raw)) return no("setup", `Signing in with e-mail and password is switched off for the website. ${EMERGENCY_HINT}`, raw);
  return no(r.status >= 500 ? "unreachable" : "setup", `Google's sign-in service answered with an error. Try again in a minute. ${EMERGENCY_HINT}`, raw || `HTTP ${r.status}`);
}

/** Asks the website who this is. Only an Admin gets in: an Editor may write articles there, but KCMAS holds prices, buyers and money. */
async function isAdmin(w: Website, idToken: string): Promise<Result<{ email: string }>> {
  const r = await ask(`${w.url}/api/admin/me`, { headers: { authorization: `Bearer ${idToken}`, accept: "application/json" } });
  if (r?.status === 200 && typeof r.json?.role === "string") return r.json.role === "admin" ? { ok: true, email: String(r.json.email ?? "") } : no("refused", "This account is an Editor on krakacoal.com. KCMAS opens for Admins only.");
  if (r?.status === 403) return no("refused", "This account is not an Admin of krakacoal.com, so KCMAS does not open for it.");
  if (r?.status === 401) return no("refused", "The website did not accept this sign-in. Try again, or check that you can open krakacoal.com/admin with it.", String(r.json?.error ?? ""));
  if (r && r.status >= 300 && r.status < 400) return no("setup", `The website sends visitors on to another address, so SITE_URL in webapp/.env must be that one. ${EMERGENCY_HINT}`, r.location ?? "");
  return no("unreachable", `The password was right, but krakacoal.com did not answer when asked if you are an Admin. Try again in a minute. ${EMERGENCY_HINT}`, r ? `HTTP ${r.status}` : "no answer");
}

export async function signIn(w: Website, email: string, password: string): Promise<Result<{ email: string; renewal: string }>> {
  const r = await ask(`${w.identity}/accounts:signInWithPassword?key=${encodeURIComponent(w.apiKey)}`, post({ email, password, returnSecureToken: true }));
  if (r?.json?.mfaPendingCredential) return no("setup", `This account asks for a second step, which KCMAS cannot do yet. ${EMERGENCY_HINT}`);
  if (r?.status !== 200 || !r.json?.idToken) return explain(r);
  const a = await isAdmin(w, r.json.idToken); return a.ok ? { ok: true, email: a.email || email, renewal: String(r.json.refreshToken ?? "") } : a;
}

/** Trades the renewal token for a fresh one and asks the website again. After a new password, or when the account is switched off, this fails. */
export async function renew(w: Website, renewal: string): Promise<Result<{ email: string; renewal: string }>> {
  const r = await ask(`${w.token}?key=${encodeURIComponent(w.apiKey)}`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: renewal }).toString() });
  if (r?.status !== 200 || !r.json?.id_token) return explain(r);
  const a = await isAdmin(w, r.json.id_token); return a.ok ? { ok: true, email: a.email, renewal: String(r.json.refresh_token ?? renewal) } : a;
}

/** Google sends the e-mail with the link. An unknown address gets the same answer, so nobody can find out here who has an account. */
export async function sendReset(w: Website, email: string): Promise<Result<object>> {
  const r = await ask(`${w.identity}/accounts:sendOobCode?key=${encodeURIComponent(w.apiKey)}`, post({ requestType: "PASSWORD_RESET", email }));
  if (r?.status === 200 || /^EMAIL_NOT_FOUND/.test(String(r?.json?.error?.message ?? ""))) return { ok: true };
  const e = explain(r); return e.why === "many" ? { ...e, message: "Too many e-mails were asked for. Wait a while and look in your inbox and spam folder first." } : e;
}

/** For the doctor: is the key right, and does the website answer the question above? Signs nobody in. */
export async function probe(w: Website): Promise<{ key: Result<{ project: string }>; site: Result<object> }> {
  const [k, s] = await Promise.all([ask(`${w.identity}/projects?key=${encodeURIComponent(w.apiKey)}`, {}), ask(`${w.url}/api/admin/me`, { headers: { accept: "application/json" } })]);
  return {
    key: k?.status === 200 ? { ok: true, project: String(k.json?.projectId ?? "") } : explain(k),
    site: s?.status === 401 && s.json?.error ? { ok: true } : s && s.status >= 300 && s.status < 400 ? no("setup", "the website sends visitors on to another address", s.location ?? "") : no("unreachable", "the website did not answer as expected", s ? `HTTP ${s.status}` : "no answer"),
  };
}
