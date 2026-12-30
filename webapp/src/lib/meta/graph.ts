/** Meta Graph API client for the owner's own business assets (Page, Instagram account, ad account), through one system user token.
 *  Every call is signed with appsecret_proof (HMAC of the token with the app secret), as "Require app secret" in the Meta app asks.
 *  The token and secret come from webapp/.env only; they are never stored, logged or shown. */
import crypto from "node:crypto";

export interface MetaConfig { token: string; secret?: string; pageId?: string; adAccount?: string; version: string }
export function metaConfig(env: Record<string, string | undefined> = process.env): MetaConfig | null {
  const token = env.META_TOKEN || env.META_ADS_TOKEN;                       // the older name still works
  if (!token) return null;
  return { token, secret: env.META_APP_SECRET || undefined, pageId: env.META_PAGE_ID || undefined, adAccount: env.META_AD_ACCOUNT_ID || undefined, version: env.META_GRAPH_VERSION || "v25.0" };
}
export const proof = (token: string, secret: string) => crypto.createHmac("sha256", secret).update(token).digest("hex");

export type Transport = (url: string, init: { method: string; headers?: Record<string, string>; body?: string | FormData | Uint8Array; timeoutMs?: number }) => Promise<{ status: number; json: unknown }>;
/** A file sent along with a call, straight from this computer. */
export interface LocalFile { data: Buffer; name: string; type: string }
export const fetchTransport: Transport = async (url, init) => {
  const { timeoutMs, ...rest } = init, r = await fetch(url, { ...rest, body: rest.body as BodyInit | undefined, signal: AbortSignal.timeout(timeoutMs ?? 60_000) }); let json: unknown = null; try { json = await r.json(); } catch { /* empty */ }
  return { status: r.status, json };
};

export class MetaError extends Error { constructor(message: string, public code?: number, public status?: number, public subcode?: number) { super(message); } }

/** One Graph call. Parameters go in the query for GET and in a form body otherwise. The token used decides the proof. */
export async function graph<T = Record<string, unknown>>(cfg: MetaConfig, method: "GET" | "POST", pathOrUrl: string, params: Record<string, string | number | boolean | undefined> = {}, o: { token?: string; transport?: Transport; file?: LocalFile } = {}): Promise<T> {
  const token = o.token ?? cfg.token, q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined) q.set(k, String(v));
  q.set("access_token", token); if (cfg.secret) q.set("appsecret_proof", proof(token, cfg.secret));
  const base = pathOrUrl.startsWith("https://") ? pathOrUrl : `https://graph.facebook.com/${cfg.version}/${pathOrUrl.replace(/^\//, "")}`;
  let form: FormData | undefined; if (o.file) { form = new FormData(); for (const [k, v] of q) form.set(k, v); form.set("source", new Blob([new Uint8Array(o.file.data)], { type: o.file.type }), o.file.name); }
  const r = await (o.transport ?? fetchTransport)(method === "GET" ? `${base}?${q}` : base, method === "GET" ? { method } : form ? { method, body: form, timeoutMs: 180_000 } : { method, headers: { "content-type": "application/x-www-form-urlencoded" }, body: q.toString() });
  const j = (r.json ?? {}) as { error?: { message?: string; code?: number; error_subcode?: number } } & T;
  if (r.status >= 400 || j.error) throw new MetaError(j.error?.message ?? `Meta returned HTTP ${r.status}`, j.error?.code, r.status, j.error?.error_subcode);
  return j;
}

/** The Page's own token and its linked Instagram business account, looked up once per process. */
const cache = new Map<string, { pageToken: string; igId?: string }>();
export async function pageAccess(cfg: MetaConfig, transport?: Transport): Promise<{ pageToken: string; igId?: string }> {
  if (!cfg.pageId) throw new MetaError("META_PAGE_ID is not set in webapp/.env");
  const key = `${cfg.pageId}:${cfg.token.slice(-6)}`; const hit = cache.get(key); if (hit) return hit;
  const j = await graph<{ access_token?: string; instagram_business_account?: { id: string } }>(cfg, "GET", cfg.pageId, { fields: "access_token,instagram_business_account" }, { transport });
  if (!j.access_token) throw new MetaError("The token cannot act for the Page: give the KCMAS system user the Page with content permissions, then generate the token again.");
  const v = { pageToken: j.access_token, igId: j.instagram_business_account?.id }; cache.set(key, v); return v;
}
export const clearMetaCache = () => cache.clear();
