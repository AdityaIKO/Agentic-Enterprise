/** Checks what the buyer researcher claims against the pages themselves: is the site there, is it about charcoal, does the source name the company,
 *  and was the e-mail address really published. Public pages only, robots.txt respected, at most four pages per company: the first page, the contact page,
 *  the imprint (in Germany and Austria the address has to stand there), and the source. */
import { robotsAllows } from "../agents/leads";
import type { Lead } from "../types";
import { publicUrl, plain, type Candidate } from "./prospect";
import type { Prospect } from "./types";

export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;
const TERMS = /shisha|hookah|nargil\p{L}*|chicha|cachimba|waterpijp|argil\p{L}*|charcoal|holzkohle|kohle|kömür\p{L}*|houtskool|charbon|carb[oó]n|carv[aã]o|węgiel|briquet\p{L}*|briket\p{L}*|bbq|barbecue|grill|mangal|فحم|شيشة|أرجيلة|معسل|숯|목탄|炭|уголь|кальян/giu;
const MAIL = /[a-z0-9][\w.+-]{0,60}@[a-z0-9][a-z0-9-]{0,60}(?:\.[a-z0-9-]{2,40}){1,3}/gi, NOT_MAIL = /\.(png|jpe?g|webp|svg|gif|css|js)$|@(sentry|example|domain|email|wixpress)|^(noreply|no-reply|donotreply)/i;
const text = (html: string) => html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&#64;|\[at\]|\(at\)/gi, "@").replace(/&nbsp;|&amp;/g, " ").replace(/\s+/g, " ");

async function page(url: URL, f: FetchFn): Promise<{ html: string; url: URL } | null> {
  try {
    let end: URL | null = url, r: Response | undefined;
    for (let hop = 0; end && hop < 4; hop++) {                                                            // every redirect is checked like the first address: a page must not send us to a machine in the house
      if (!(await robotsAllows(end, f))) return null;
      r = await f(end.toString(), { headers: { "user-agent": "Mozilla/5.0 (compatible; business-research)", accept: "text/html" }, signal: AbortSignal.timeout(10000), redirect: "manual" });
      const to = r.status >= 300 && r.status < 400 ? r.headers.get("location") : null; if (!to) break; end = publicUrl(new URL(to, end).toString()); r = undefined;
    }
    if (!r?.ok || !end || !/html|text/.test(r.headers.get("content-type") ?? "text/html")) return null;
    return { html: (await r.text()).slice(0, 500000), url: end };
  } catch { return null; }
}
export interface Checked { scan?: Lead["scan"]; email?: string; emailSeen: boolean; seen: Prospect["seen"] }
export async function checkCandidate(c: Candidate, f: FetchFn = fetch): Promise<Checked> {
  const at = new Date().toISOString(), site = publicUrl(c.website), src = publicUrl(c.evidenceUrl), pages: { html: string; url: URL }[] = [];
  const [home, source] = await Promise.all([site ? page(site, f) : null, src && src.toString() !== site?.toString() ? page(src, f) : null]);
  if (home) {
    pages.push(home);
    const links = [...home.html.matchAll(/<a[^>]+href=["']([^"'#]+)["'][^>]*>([\s\S]{0,80}?)<\/a>/gi)], first = (re: RegExp) => links.find((m) => re.test(`${m[1]} ${m[2]}`))?.[1], to = [first(/impressum|imprint|mentions-l|aviso-legal/i), first(/contact|kontakt|iletisim|iletişim|contacto|contato|اتصل|تواصل/i)];
    const urls = [...new Set(to.flatMap((h) => { try { const u = h ? publicUrl(new URL(h, home.url).toString()) : null; return u && u.hostname === home.url.hostname && u.toString() !== home.url.toString() ? [u.toString()] : []; } catch { return []; } }))];
    for (const p of await Promise.all(urls.map((u) => page(new URL(u), f)))) if (p) pages.push(p);
  }
  const all = [...pages, ...(source ? [source] : [])], body = all.map((p) => text(p.html)).join(" \n "), words = plain(c.name).split(" ").filter((w) => w.length > 2);
  const mails = [...new Set((`${body} ${all.map((p) => p.html.match(/mailto:[^"'?>\s]+/gi)?.join(" ") ?? "").join(" ")}`.match(MAIL) ?? []).map((x) => x.toLowerCase()).filter((x) => !NOT_MAIL.test(x)))];
  const own = (home?.url ?? site)?.hostname.replace(/^www\./, ""), claimed = c.email.trim().toLowerCase(), best = mails.includes(claimed) ? claimed : mails.find((x) => own && x.endsWith(`@${own}`)) ?? (pages.length ? mails.find((x) => !source || text(pages[0].html).toLowerCase().includes(x)) : undefined);
  const named = !!words.length && words.some((w) => plain(body).includes(w)), about = [...new Set((body.match(TERMS) ?? []).map((x) => x.toLowerCase()))].slice(0, 12);
  return {
    scan: home ? { checkedAt: at, ok: true, title: home.html.match(/<title[^>]*>([^<]{1,200})/i)?.[1]?.trim(), emails: mails.slice(0, 3), terms: about } : site ? { checkedAt: at, ok: false, emails: [], terms: [], note: "website not reachable or closed to automated visits" } : undefined,
    email: best, emailSeen: !!best, seen: !all.length ? "not reachable" : named && about.length ? "confirmed" : "not found",
  };
}
