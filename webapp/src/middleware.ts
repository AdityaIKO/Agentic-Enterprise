import { NextRequest, NextResponse } from "next/server";
import { authSetup, BARE, EMERGENCY, fromElsewhere, isLocal, readSession, safeNext, SESSION, USER } from "@/lib/auth/session";

// These prove themselves in another way. Meta cannot log in: the WhatsApp webhook carries its own signature (whatsapp.ts verifySignature), and /api/share
// serves only a render named in a signed, expiring link (content/share.ts), so Instagram and Facebook can fetch it. The Google Ads script
// carries its own key (ads/google.ts), and YCloud signs its messages (ycloud.ts). Health has no business figures.
const OPEN = new Set(["/api/health", "/api/ads/google", "/api/whatsapp/webhook", "/api/whatsapp/ycloud", "/api/share", "/robots.txt"]);
const json = (status: number, error: string, more = {}) => NextResponse.json({ error, ...more }, { status, headers: { "cache-control": "no-store" } });

/** Nobody gets past this without a session. Signing in itself is in lib/auth; the page is app/login. */
export async function middleware(req: NextRequest) {
  const { pathname: p, search } = req.nextUrl, h = new Headers(req.headers), page = p === "/login"; h.delete(USER); h.delete(BARE);     // only this file may set them
  const pass = (user?: string) => { if (user) h.set(USER, encodeURIComponent(user)); if (page) h.set(BARE, "1"); return NextResponse.next({ request: { headers: h } }); };
  const go = (to: string) => { const u = req.nextUrl.clone(), t = new URL(to, "http://app.invalid"); u.pathname = t.pathname; u.search = t.search; const r = NextResponse.redirect(u); r.headers.set("cache-control", "no-store"); return r; };
  if (OPEN.has(p)) return pass();
  if (p.startsWith("/api/auth/") && Number(req.headers.get("content-length") ?? 0) > 8192) return json(413, "Too long.");
  if (fromElsewhere(req.method, req.headers)) return json(403, "This request did not come from KCMAS.");
  const set = authSetup(process.env);
  if (!set.on) {
    if (isLocal(req.headers) || page || p.startsWith("/brand/")) return pass();
    return p.startsWith("/api/") ? json(403, "KCMAS is closed: no password is set in webapp/.env, so it only answers on the computer it runs on.") : go("/login");
  }
  const s = await readSession(req.cookies.get(SESSION)?.value, set.secret), user = s && !s.expired ? s.u || EMERGENCY : "";
  if (page) return user ? go(safeNext(req.nextUrl.searchParams.get("next"))) : pass();
  if (user || p.startsWith("/api/auth/") || p.startsWith("/brand/")) return pass(user);
  // a click inside the app fetches the next page in the background: a refusal makes the browser load it in full, and that visit goes to the login page
  if (p.startsWith("/api/") || req.headers.get("sec-fetch-dest") === "empty") return json(401, "You are signed out. Sign in again, then repeat this step.", { signedOut: true });
  const next = p === "/" && !search ? "" : `?next=${encodeURIComponent(p + search)}`;
  return go(`${s ? "/api/auth/renew" : "/login"}${next}`);
}
// next.config raises the body limit for uploads that pass through here
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
