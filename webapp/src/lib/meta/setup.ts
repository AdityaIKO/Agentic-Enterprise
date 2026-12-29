/** What "npm run meta:setup" asks Meta before anything is saved: does the token work, which Pages can it act for, is an Instagram business account
 *  linked, are the permissions for posting there, and when does the token end. Only reads; nothing is posted or changed at Meta. */
import { graph, MetaError, type MetaConfig, type Transport } from "./graph";

export const NEEDED = ["pages_show_list", "pages_read_engagement", "pages_manage_posts", "instagram_basic", "instagram_content_publish"];
export const HELPFUL: Record<string, string> = { instagram_manage_insights: "the studio cannot read back how many people saw a post", ads_read: "the Marketing page cannot show your ads, and Instagram can refuse a post when the Page is managed through a business portfolio" };

export interface MetaPage { id: string; name: string; instagram?: { id: string; username?: string }; canPost: boolean }
export interface MetaCheck { pages: MetaPage[]; missing: string[] | null; helpful: string[]; endsAt?: Date }

/** Meta's error in plain words. */
export function plain(e: unknown): string {
  const m = (e as Error).message ?? String(e), code = e instanceof MetaError ? e.code : undefined;
  if (/appsecret_proof/i.test(m)) return "The app secret does not belong to this token. Copy it again from the same app: App settings, Basic, App secret, Show.";
  if (code === 190 || /access token/i.test(m)) return "Meta does not accept this token. It was cut off while copying, has ended or was withdrawn. Generate a new one and copy all of it.";
  if (/fetch failed|timeout|aborted|ENOTFOUND|ECONN/i.test(m)) return "Meta did not answer. Check the internet connection and try again.";
  return `Meta says: ${m}`;
}

/** The permissions on the token and its end date. Null when Meta does not tell. */
async function rights(cfg: MetaConfig, transport?: Transport): Promise<{ scopes: string[] | null; endsAt?: Date }> {
  try {
    const j = await graph<{ data?: { scopes?: string[]; expires_at?: number } }>(cfg, "GET", "debug_token", { input_token: cfg.token }, { transport });
    if (j.data?.scopes) return { scopes: j.data.scopes, endsAt: j.data.expires_at ? new Date(j.data.expires_at * 1000) : undefined };
  } catch { /* some tokens may not look at themselves; ask the other way */ }
  try {
    const j = await graph<{ data?: { permission: string; status: string }[] }>(cfg, "GET", "me/permissions", {}, { transport });
    if (j.data) return { scopes: j.data.filter((x) => x.status === "granted").map((x) => x.permission) };
  } catch { /* unknown */ }
  return { scopes: null };
}

export async function checkMeta(cfg: MetaConfig, transport?: Transport): Promise<MetaCheck> {
  const r = await graph<{ data?: { id: string; name?: string; tasks?: string[]; instagram_business_account?: { id: string; username?: string } }[] }>(cfg, "GET", "me/accounts", { fields: "id,name,tasks,instagram_business_account{id,username}", limit: 100 }, { transport });
  const { scopes, endsAt } = await rights(cfg, transport);
  return {
    pages: (r.data ?? []).map((p) => ({ id: p.id, name: p.name ?? p.id, instagram: p.instagram_business_account, canPost: !p.tasks || p.tasks.includes("CREATE_CONTENT") || p.tasks.includes("MANAGE") })),
    missing: scopes && NEEDED.filter((x) => !scopes.includes(x)),
    helpful: scopes ? Object.keys(HELPFUL).filter((x) => !scopes.includes(x) && !(x === "ads_read" && scopes.includes("ads_management"))) : [],
    endsAt,
  };
}
