/** The krakacoal.com admin API, used by KCMAS as its own Editor account (it can write and publish articles and read leads; it cannot
 *  manage logins or delete). Login is Firebase email and password; the ID token is kept in memory for 50 minutes. Settings come from webapp/.env. */
export interface SiteConfig { url: string; apiKey: string; email: string; password: string }
export function siteConfig(env: Record<string, string | undefined> = process.env): SiteConfig | null {
  const { SITE_URL: url, SITE_FIREBASE_API_KEY: apiKey, SITE_EMAIL: email, SITE_PASSWORD: password } = env;
  return url && apiKey && email && password ? { url: url.replace(/\/$/, ""), apiKey, email, password } : null;
}
export type Fetcher = (url: string, init: { method: string; headers?: Record<string, string>; body?: string }) => Promise<{ status: number; json: unknown }>;
export const fetcher: Fetcher = async (url, init) => { const r = await fetch(url, { ...init, signal: AbortSignal.timeout(300_000) }); let json: unknown = null; try { json = await r.json(); } catch { /* empty */ } return { status: r.status, json }; };
export class SiteError extends Error { constructor(message: string, public status?: number) { super(message); } }

const tokens = new Map<string, { token: string; until: number }>();
export function site(cfg: SiteConfig, f: Fetcher = fetcher) {
  async function token(force = false) {
    const hit = tokens.get(cfg.email); if (hit && hit.until > Date.now() && !force) return hit.token;
    const r = await f(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(cfg.apiKey)}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: cfg.email, password: cfg.password, returnSecureToken: true }) });
    const j = r.json as { idToken?: string; error?: { message?: string } };
    if (!j?.idToken) throw new SiteError(`Website login failed: ${j?.error?.message ?? `HTTP ${r.status}`}. Check SITE_EMAIL and SITE_PASSWORD.`, r.status);
    tokens.set(cfg.email, { token: j.idToken, until: Date.now() + 50 * 60_000 }); return j.idToken;
  }
  async function call<T>(method: "GET" | "POST" | "PATCH", path: string, body?: unknown, retry = true): Promise<T> {
    const r = await f(`${cfg.url}${path}`, { method, headers: { authorization: `Bearer ${await token()}`, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 401 && retry) { tokens.delete(cfg.email); return call(method, path, body, false); }
    const j = (r.json ?? {}) as { error?: string } & T;
    if (r.status >= 400) throw new SiteError(`Website ${method} ${path}: ${j.error ?? `HTTP ${r.status}`}`, r.status);
    return j;
  }
  return {
    articles: () => call<{ articles: { id: string; slug: string; translations: Record<string, { title?: string; status?: string } | null> }[] }>("GET", "/api/admin/articles").then((x) => x.articles),
    createArticle: (a: { slug: string; featuredImages: string[]; en: { title: string; body: string; metaDescription: string; status: "draft" | "published" } }) => call<{ id: string }>("POST", "/api/admin/articles", a),
    upload: (dataUrl: string, filename: string) => call<{ url: string }>("POST", "/api/admin/upload", { dataUrl, filename }).then((x) => x.url),
    translate: (id: string, mode: "publishAll" | "draftAll") => call<Record<string, unknown>>("POST", `/api/admin/articles/${encodeURIComponent(id)}/translate`, { mode }),
    formLeads: () => call<{ leads: SiteFormLead[] }>("GET", "/api/admin/leads/form").then((x) => x.leads),
    chatLeads: () => call<{ leads: SiteChatLead[] }>("GET", "/api/admin/leads/chat").then((x) => x.leads),
  };
}
export const forgetSiteLogin = () => tokens.clear();
export interface SiteFormLead { id: string; name: string; company?: string; country: string; whatsapp?: string; email?: string; grade?: string; volume?: string; message?: string; createdAt: string | null }
export interface SiteChatLead { id: string; name: string; country: string; contact?: string; createdAt: string | null; turns?: { role: string; text: string }[] }
