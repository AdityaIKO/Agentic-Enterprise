/** The website beat, run by the scheduler: every 30 minutes it files new website leads and posts approved blog drafts;
 *  once a week (Tuesday 09:00 by default) it drafts one article for the owner. Does nothing until SITE_* is set in webapp/.env. */
import { load, transact, transactAsync, audit } from "../store";
import { emit } from "../agents/bus";
import { siteConfig, site, type Fetcher } from "./client";
import { fileSiteLeads, siteData } from "./leads";
import { topics, writeArticle, proposeDraft, coverFor, postDraft } from "./blog";
import { weekOf } from "../platform/history";

const g = globalThis as unknown as { __siteTick?: { last: number; running: boolean } };
export const EVERY_MS = 30 * 60000;
export const blogSchedule = (s: Parameters<typeof siteData>[0]) => siteData(s).blog ?? { on: true, day: 2, time: "09:00" };

export async function siteTick(o: { now?: Date; force?: boolean; fetcher?: Fetcher } = {}) {
  const cfg = siteConfig(); if (!cfg) return { skipped: "not set up" };
  const st = (g.__siteTick ??= { last: 0, running: false }), now = o.now ?? new Date();
  if (st.running || (!o.force && now.getTime() - st.last < EVERY_MS)) return { skipped: "not due" };
  st.running = true; st.last = now.getTime();
  const api = site(cfg, o.fetcher), out: Record<string, unknown> = {};
  try {
    // 1. website leads into the registry
    try { const [form, chat] = await Promise.all([api.formLeads(), api.chatLeads()]); out.leads = await transactAsync((s) => fileSiteLeads(s, form, chat)); }
    catch (e) { transact((s) => audit(s, "Lead registry", "site.error", (e as Error).message.slice(0, 300))); out.leadsError = (e as Error).message; }
    // 2. drafts the owner decided on
    const s0 = load();
    for (const d of siteData(s0).drafts ?? []) {
      if (d.status !== "proposed") continue;
      const p = s0.proposals.find((x) => x.id === d.proposalId);
      if (p?.status === "rejected") { transact((s) => { const x = siteData(s).drafts!.find((y) => y.id === d.id)!; x.status = "rejected"; }); continue; }
      if (p?.status !== "approved") continue;
      transact((s) => { siteData(s).drafts!.find((y) => y.id === d.id)!.status = "posting"; });
      try {
        const r = await postDraft(api, cfg.url, d, await coverFor(load()));
        transact((s) => { const x = siteData(s).drafts!.find((y) => y.id === d.id)!; Object.assign(x, { status: "posted", url: r.url, articleId: r.articleId });
          audit(s, "Content studio agent", "site.blog_posted", `${x.title}: ${r.url}`); emit(s, "content.packaged", "Content studio agent", { platform: "website", url: r.url }); });
        out.posted = [...((out.posted as string[]) ?? []), r.url];
      } catch (e) { transact((s) => { const x = siteData(s).drafts!.find((y) => y.id === d.id)!; x.status = "failed"; x.error = (e as Error).message.slice(0, 300); audit(s, "Content studio agent", "site.blog_failed", `${x.title}: ${x.error}`); }); }
    }
    // 3. this week's draft
    const sch = blogSchedule(load()), hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`, week = weekOf(now.toISOString());
    const thisWeek = (siteData(load()).drafts ?? []).some((d) => weekOf(d.t) === week);
    if (sch.on && (o.force || (now.getDay() === sch.day && hhmm >= sch.time)) && !thisWeek) {
      const titles = (await api.articles()).flatMap((a) => Object.values(a.translations).map((t) => t?.title ?? "").filter(Boolean));
      const list = topics(load(), titles, now.getTime());
      for (const topic of list.slice(0, 2)) {                            // one retry with the next topic if a draft breaks a rule
        const w = await writeArticle(load(), topic);
        if (w.ok) { out.drafted = transact((s) => proposeDraft(s, topic, w)).title; break; }
        transact((s) => audit(s, "Content studio agent", "site.blog_skipped", `${topic}: ${w.why}`)); out.skipped = w.why;
        if (/No writing model/.test(w.why)) break;
      }
    }
  } finally { st.running = false; }
  return out;
}
