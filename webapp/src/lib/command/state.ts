/** The first page in one object: the machine and the plan, what every agent does now, today's targets per team with what is missing, and what waits for the
 *  owner. Built only from recorded data and running work; nothing is estimated and nothing here changes the store. */
import type { Proposal, Store } from "../types";
import { AGENTS, agentForActor, actionLabel, type OfficeAgent } from "../office/layout";
import { platformById } from "../agents/content";
import { contentSettings, daysOn } from "../content/plan";
import type { ContentDay } from "../content/types";
import { NET, type Connected } from "../content/channels";
import { handDue } from "../content/byhand";
import { nextOut } from "../content/studio";
import { atClock, type Planned } from "../content/late";
import { briefing, type BriefItem } from "../agents/briefing";
import { receivables } from "../agents/finance";
import { followUpCandidates } from "../agents/followup";
import { awaitingOwner } from "../leads/conversation";
import { settingsOf } from "../sales/prospect";
import { MAX_WAITING, unwritten } from "../sales/run";
import { pipeline } from "../sales/money";
import { handLetters } from "../sales/stand";
import { recentNotices } from "../agents/bus";
import { localClock } from "../routines";
import type { PlanLimits } from "../ai/plan";
import type { Job } from "./jobs";
import type { Memory } from "./machine";

export type Tone = "ok" | "warn" | "bad" | "off";
export interface Meter { id: string; label: string; value: string; note: string; href?: string; share: number | null /* 0..1, null = not known */; tone: Tone }
export type Mood = "working" | "waiting" | "paused" | "idle";
export interface AgentNow { id: string; name: string; role: string; mood: Mood; note: string; href: string }
export interface Need { text: string; href: string; hot?: boolean }
export interface TeamRow { id: string; name: string; sub: string; href: string; done: number; total: number; part: number /* begun, not finished */; unit: string; none: string /* said when there is nothing to count */; work: { text: string; sub: string; href: string } | null; missing: Need[] }
export interface ChatLine { id: string; t: string; who: "owner" | "team"; text: string; by?: "model" | "rules"; links?: { href: string; label: string }[]; did?: string[] }
export interface CommandState {
  at: string; day: string; paused: { at: string } | null; line: string; jobs: { agent: string; what: string; since: number }[]; meters: Meter[]; agents: AgentNow[];
  board: { decide: number; posts: [number, number]; quotes: [number, number] }; ticker: { who: string; text: string }[]; teams: TeamRow[]; approvePosts: number; chat: ChatLine[];
}
/** What the pure builder cannot know from the store. */
export interface Around { now: Date; memory: Memory; jobs: Job[]; edit: { dayId: string; since: number } | null; searching: boolean; canSearch: boolean; metaReady: boolean; nets?: Connected; posts?: Planned[] /* what the content studio uploads by itself, and when */; plan: { on: boolean; limits: PlanLimits | null; saving?: boolean /* hard work goes to a smaller model until the limit starts again */; paused: { until: string; why: string } | null; calls: number; cap: number; model: string | null } }

const PAGE: Record<string, string> = { rfq: "/inquiries", memory: "/customers", followup: "/followups", quote: "/inquiries", negotiation: "/inquiries", procurement: "/suppliers", logistics: "/orders", docs: "/orders", finance: "/finance", leads: "/leads", content: "/content", marketing: "/marketing", orchestrator: "/activity", registry: "/registry" };
const hm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
const s_ = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export function inWords(ms: number): string { const m = Math.max(1, Math.round(ms / 60000)); if (m < 60) return `${m} min`; const h = Math.floor(m / 60); return h < 24 ? `${h} h${m % 60 ? ` ${m % 60} min` : ""}` : s_(Math.round(h / 24), "day"); }
const ago = (t: number, now: number) => (now - t < 90000 ? "just now" : `${inWords(now - t)} ago`);
const clock = (iso: string, now: Date) => { const d = new Date(iso); return d.toDateString() === now.toDateString() ? hm(d) : `${d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}, ${hm(d)}`; };

// ---------------------------------------------------------------- the strip
export function meters(s: Store, a: Around): Meter[] {
  const now = a.now.getTime(), m = a.memory, used = 1 - m.freeGb / m.totalGb, out: Meter[] = [];
  out.push({ id: "memory", label: "Memory", value: `${m.freeGb.toFixed(1)} GB free`, note: `of ${m.totalGb.toFixed(0)} GB on this computer`, share: used, tone: m.freeGb < 0.6 ? "bad" : m.freeGb < 1.5 ? "warn" : "ok" });
  out.push(a.edit ? { id: "render", label: "Video and pictures", value: "Rendering", note: `Started ${ago(a.edit.since, now)}`, share: 1, tone: "warn" } : { id: "render", label: "Video and pictures", value: "Free", note: "One heavy job at a time", share: 0, tone: "ok" });
  if (a.plan.on) {
    const win = (id: string, label: string, w: { used: number; resetsAt: string } | undefined): Meter => {
      if (id === "plan5" && a.plan.paused) return { id, label, value: "Limit reached", note: `Goes on ${clock(a.plan.paused.until, a.now)}`, share: 1, tone: "bad" };
      if (!w) return { id, label, value: "Not known yet", note: "Shown after the next answer", share: null, tone: "off" };
      const p = Math.round(w.used * 100); return { id, label, value: `${p}% used`, href: "/eval#use", note: w.resetsAt ? (id === "plan5" ? `Starts again in ${inWords(Date.parse(w.resetsAt) - now)}` : `Starts again ${clock(w.resetsAt, a.now)}`) : "Started again", share: w.used, tone: p >= 90 ? "bad" : p >= 70 ? "warn" : "ok" };
    };
    out.push(win("plan5", "Your plan, 5 hours", a.plan.limits?.fiveHour), win("planweek", "Your plan, this week", a.plan.limits?.week));
  } else out.push({ id: "model", label: "AI model", value: a.plan.model ?? "Off", note: a.plan.model ? "Answers and drafts" : "The team works by fixed rules", share: a.plan.model ? 0 : null, tone: a.plan.model ? "ok" : "off" },
    { id: "calls", label: "AI calls today", value: String(a.plan.calls), note: a.plan.model ? "Since KCMAS started" : "None without a model", share: 0, tone: "ok" });
  const cfg = contentSettings(s), auto = (cfg.autoPost ?? []).filter((p) => { const n = NET[p]; return !!n && (n === "meta" ? a.metaReady : !!a.nets?.[n]) && cfg.platforms.includes(p); }).length, some = a.metaReady || !!a.nets?.youtube || !!a.nets?.linkedin;
  out.push(auto ? { id: "post", label: "Posting", value: cfg.autopilot ? "Autopilot" : "Automatic", note: `${s_(auto, "place")}, ${cfg.autopilot ? "without asking" : "after your OK"}`, share: 1, tone: "ok" } : { id: "post", label: "Posting", value: "By hand", note: some ? "Turn it on under Content, Schedule" : "Facebook and Instagram are not connected yet", share: null, tone: "off" });
  return out;
}

// ---------------------------------------------------------------- today, team by team
const DAY_STATE: Record<string, string> = { brief: "Idea ready, editing not started", editing: "The team is editing", "in-review": "In review", "awaiting-owner": "Ready for your OK", approved: "Approved, goes out at the set times", changes: "Being changed as you asked", skipped: "Skipped today", done: "All delivered", failed: "Editing failed" };
/** Both posts of a day as one line: the sums, and what is missing from either. */
export function contentRow(s: Store, days: ContentDay[], a: Around): TeamRow {
  const cfg = contentSettings(s), rows = (days.length ? days : [undefined]).map((d) => one(s, d, a)); if (rows.length < 2 && cfg.perDay < 2) return rows[0];
  const hot = rows.find((r) => r.missing.some((m) => m.hot)) ?? rows.find((r) => r.done < r.total) ?? rows[0], plan = days.length < cfg.perDay && days.length ? (cfg.perDay - days.length) * cfg.platforms.length : 0;
  return { ...hot, done: rows.reduce((n, r) => n + r.done, 0), part: rows.reduce((n, r) => n + r.part, 0), total: days.length ? rows.reduce((n, r) => n + r.total, 0) + plan : cfg.on ? cfg.platforms.length * cfg.perDay : 0, missing: [...new Map(rows.flatMap((r) => r.missing).map((m) => [m.text, m])).values()].slice(0, 4) };
}
function one(s: Store, day: ContentDay | undefined, a: Around): TeamRow {
  const cfg = contentSettings(s), plats = day ? day.platforms.map((p) => p.platform) : cfg.platforms, done = day ? plats.filter((p) => day.packaged[p]).length : 0, back = Object.keys(day?.held ?? {}).length, now = hm(a.now), missing: Need[] = [], href = "/content";
  const made = !!day && ["in-review", "awaiting-owner", "approved"].includes(day.status);
  if (!cfg.on) missing.push({ text: "Daily content is switched off", href: "/content?tab=schedule" });
  else if (!day) missing.push({ text: now < cfg.briefTime ? `The idea comes at ${cfg.briefTime}` : "No idea for today yet", href });
  else {
    if (day.status === "awaiting-owner") missing.push({ text: "Your OK for today's posts", href, hot: true });
    if (back) missing.push({ text: `${s_(back, "post is", "posts are")} held back, look at ${back === 1 ? "it" : "them"}`, href: `/content?post=${day.slot ?? 1}`, hot: true });
    if (day.status === "failed") missing.push({ text: "Editing failed: open it to see why", href, hot: true });
    if (day.status === "brief") { const short = day.needs.filter((n) => n.have < n.min); missing.push(...short.map((n) => ({ text: `${s_(n.min - n.have, "more photo or clip", "more photos or clips")}: ${n.shot}`, href: "/content?tab=library" }))); if (!short.length) missing.push({ text: now < cfg.editTime ? `Editing starts at ${cfg.editTime}` : "Editing starts within a minute", href }); }
    const wrong = plats.filter((p) => day.published?.[p]?.error && !day.published[p]?.retry); if (wrong.length) missing.push({ text: `${wrong.map((p) => platformById(p).name).join(", ")}: could not be posted`, href: "/content?tab=post", hot: true });
    const mine = handDue(day); if (mine) missing.push({ text: `${s_(mine, "post")} for you to upload by hand`, href: "/content?tab=post" });
    const next = day.status === "approved" ? day.platforms.filter((p) => !day.packaged[p.platform]).sort((x, y) => x.time.localeCompare(y.time))[0] : undefined; const due = a.posts?.find((x) => x.dayId === day.id); if (due) missing.push({ text: `Next: ${platformById(due.platform).name} at ${atClock(due.at, a.now.getTime())}`, href }); else if (next) missing.push({ text: `Next: ${platformById(next.platform).name} at ${next.time}`, href });
  }
  return { id: "content", name: "Content", sub: "Posts and videos", href, done, total: day?.status === "skipped" ? 0 : plats.length, part: made ? plats.length - done : 0, unit: "posts", none: cfg.on ? "Skipped today" : "Switched off", work: day ? { text: day.title, sub: DAY_STATE[day.status] ?? day.status, href } : null, missing };
}
const from = (items: BriefItem[], agents: string[], max = 2): Need[] => items.filter((i) => agents.includes(i.agent) && i.priority <= 2).slice(0, max).map((i) => ({ text: i.text.length > 110 ? `${i.text.slice(0, 107).replace(/\s+\S*$/, "")} …` : i.text, href: i.href, hot: i.priority === 1 }));
const onDay = (iso: string | undefined, a: Around) => !!iso && localClock(Date.parse(iso), a.now.getTimezoneOffset()).date === localClock(a.now.getTime(), a.now.getTimezoneOffset()).date;

export function teams(s: Store, a: Around): TeamRow[] {
  const items = briefing(s), rows: TeamRow[] = [contentRow(s, daysOn(s, s.today), a)], pend = (type: string) => s.proposals.filter((p) => p.status === "pending" && p.action.type === type).length;
  const open = s.inquiries.filter((i) => i.status === "new" || (i.status === "quoted" && onDay(i.createdAt, a))), priced = new Set(s.proposals.filter((p) => p.action.type === "send_quote").map((p) => (p.action.data as { inquiryId?: string })?.inquiryId)), answered = open.filter((i) => i.status === "quoted" || priced.has(i.id)).length;
  const unclear = s.inquiries.filter((i) => i.status === "new" && i.clarify?.needed).length, write = awaitingOwner(s).length, first = open.filter((i) => i.status === "new" && !priced.has(i.id)).sort((x, y) => x.createdAt.localeCompare(y.createdAt))[0], example = pipeline(s).example;
  const need = (n: number, text: string, href: string, hot = false): Need[] => (n ? [{ text, href, hot }] : []);
  rows.push({ id: "sell", name: "Inquiries", sub: "Buyers who asked for a price", href: "/inquiries", done: answered, total: open.length, part: 0, unit: "answered", none: "No open inquiry",
    work: first ? { text: `${first.id}${first.parsed.country ? `, ${first.parsed.country}` : ""}`, sub: [first.parsed.category?.replace(/-/g, " "), first.parsed.qtyT ? `${first.parsed.qtyT} t` : ""].filter(Boolean).join(", ") || "New message", href: `/inquiries/${first.id}` } : null,
    missing: [...need(write, `${s_(write, "buyer waits", "buyers wait")} for your reply`, "/customers", true), ...need(pend("send_quote"), `Your OK for ${s_(pend("send_quote"), "quote")}`, "/#decide", true), ...need(unclear, `${s_(unclear, "inquiry misses", "inquiries miss")} product or quantity`, "/inquiries"), ...(example ? [{ text: "Your own prices", href: "/products" }] : [])].slice(0, 3) });
  const cfg = settingsOf(s), runs = (s.sales?.prospecting?.runs ?? []).filter((r) => onDay(r.t, a)), drafts = s.proposals.filter((p) => p.action.type === "send_outreach" && (p.action.data as { step?: number }).step === 1 && onDay(p.createdAt, a)).length, last = s.sales?.prospecting?.runs.at(-1), waiting = pend("send_outreach"), topLeads = s.leads.filter((l) => l.tier === "A" && ["new", "verified"].includes(l.status)).length;
  rows.push({ id: "leads", name: "New buyers", sub: "Search, check, first letter", href: "/leads", done: Math.min(drafts, cfg.drafts), total: cfg.on && a.canSearch ? cfg.drafts : 0, part: 0, unit: "letters", none: "No search planned",
    work: a.searching ? { text: "Searching the web now", sub: "One to four minutes", href: "/leads" } : last ? { text: `${last.arm.market}: ${s_(last.kept.length, "company", "companies")} kept`, sub: `Last search ${ago(Date.parse(last.t), a.now.getTime())}`, href: "/leads" } : null,
    missing: [...need(waiting, `Your OK for ${s_(waiting, "letter")}`, "/#decide", true), ...need(handLetters(s).length, `${s_(handLetters(s).length, "approved letter")} for you to send`, "/leads#send"), ...(!a.canSearch ? [{ text: "Your AI plan is not switched on, so nobody searches", href: "/settings" }] : !cfg.on ? [{ text: "The daily search is switched off", href: "/leads" }] : waiting >= MAX_WAITING ? [{ text: "No new search until you decide on some", href: "/#decide" }] : !runs.length && !a.searching ? [{ text: s.sales?.prospecting?.lastDate === s.today && cfg.drafts > 0 ? `No search needed today: ${s_(unwritten(s).length + waiting, "company", "companies")} from earlier` : hm(a.now) < cfg.time ? `Starts at ${cfg.time}` : "Today's search has not run yet", href: "/leads" }] : []), ...need(topLeads, `${s_(topLeads, "top lead")} not contacted`, "/leads")].slice(0, 3) });
  const quiet = followUpCandidates(s), fuToday = s.proposals.filter((p) => p.action.type === "follow_up" && onDay(p.createdAt, a)).length, fuPend = pend("follow_up");
  rows.push({ id: "follow", name: "Follow-ups", sub: "Buyers who went quiet", href: "/followups", done: fuToday, total: fuToday + quiet.length, part: 0, unit: "written", none: "Nobody went quiet", work: quiet[0] ? { text: quiet[0].buyer.name, sub: `Quiet for ${s_(quiet[0].quietDays, "day")}`, href: "/followups" } : null,
    missing: [...need(fuPend, `Your OK for ${s_(fuPend, "message")}`, "/#decide", true), ...need(quiet.length, `${s_(quiet.length, "buyer")} without a new message`, "/followups")] });
  const orders = s.orders.filter((o) => !["closed", "shipped"].includes(o.status)), soon = [...orders].sort((x, y) => x.deadline.localeCompare(y.deadline))[0];
  rows.push({ id: "orders", name: "Orders", sub: "Supplier, documents, ship", href: "/orders", done: orders.filter((o) => o.poStatus === "confirmed").length, part: orders.filter((o) => o.poStatus === "sent").length, total: orders.length, unit: "with a confirmed supplier", none: "No open order",
    work: soon ? { text: `${soon.id}, ${soon.buyer}`, sub: `Ships by ${new Date(`${soon.deadline}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`, href: `/orders/${soon.id}` } : null, missing: from(items, ["Procurement", "Logistics"]) });
  const due = receivables(s), late = due.filter((r) => r.status === "overdue"), rem = pend("send_reminder");
  rows.push({ id: "money", name: "Money", sub: "Invoices and reminders", href: "/finance", done: due.length - late.length, total: due.length, part: 0, unit: "on time", none: "Nothing unpaid", work: due[0] ? { text: `${due[0].invoice.id}${due[0].order ? `, ${due[0].order.buyer}` : ""}`, sub: due[0].daysToDue < 0 ? `${s_(-due[0].daysToDue, "day")} late` : `Due in ${s_(due[0].daysToDue, "day")}`, href: "/finance" } : null,
    missing: [...need(rem, `Your OK for ${s_(rem, "reminder")}`, "/#decide", true), ...need(late.length, `${s_(late.length, "payment is", "payments are")} late`, "/finance", true)] });
  return rows;
}

// ---------------------------------------------------------------- the agents
const lastSeen = (s: Store): Map<string, number> => { const m = new Map<string, number>(); for (let i = s.audit.length - 1, n = 0; i >= 0 && n < 600; i--, n++) { const a = agentForActor(s.audit[i].actor); if (a && !m.has(a.id)) m.set(a.id, Date.parse(s.audit[i].t)); } return m; };
export function agentsNow(s: Store, a: Around): AgentNow[] {
  const seen = lastSeen(s), now = a.now.getTime(), mine = (x: OfficeAgent) => s.proposals.filter((p: Proposal) => p.status === "pending" && agentForActor(p.agent)?.id === x.id);
  return AGENTS.map((x) => {
    const base = { id: x.id, name: x.name, role: x.role, href: PAGE[x.id] ?? "/activity" }, job = a.jobs.find((j) => j.agent === x.id);
    if (job) return { ...base, mood: "working" as const, note: job.what };
    if (x.id === "content" && a.edit) return { ...base, mood: "working" as const, note: "Editing today's posts" };
    if (x.id === "leads" && a.searching) return { ...base, mood: "working" as const, note: "Looking for buyers" };
    const w = mine(x); if (w.length) return { ...base, mood: "waiting" as const, note: w.length === 1 ? `${actionLabel(w[0].action.type)} waits for your OK` : `${w.length} wait for your OK` };
    if (s.settings.paused) return { ...base, mood: "paused" as const, note: "Paused by you" };
    if (x.id === "content") { const n = nextOut([], a.now, a.posts); if (n) return { ...base, mood: "idle" as const, note: n }; }
    const t = seen.get(x.id); return { ...base, mood: "idle" as const, note: t ? `Last work ${ago(t, now)}` : "Nothing to do yet" };
  });
}

/** One plain sentence next to "Orchestrator": is something running, and if not, why. */
export function statusLine(s: Store, a: Around): string {
  if (s.settings.paused) return "Paused. Nothing new starts until you press Go on.";
  const n = a.jobs.length + (a.edit && !a.jobs.some((j) => j.agent === "content") ? 1 : 0) + (a.searching && !a.jobs.some((j) => j.agent === "leads") ? 1 : 0), limit = a.plan.paused ? ` The plan's limit is used up; the AI goes on ${clock(a.plan.paused.until, a.now)}. Until then the team works by its rules.` : "";
  const save = !limit && a.plan.on && a.plan.saving ? " Your plan fills up fast, so the team uses smaller models for now. Your own questions are not affected." : "";
  return (n ? `${s_(n, "job is", "jobs are")} running.` : "No job is running.") + limit + save;
}

export function commandState(s: Store, a: Around): CommandState {
  const rows = teams(s, a), row = (id: string) => rows.find((r) => r.id === id)!, decide = s.proposals.filter((p) => p.status === "pending").length;
  return { at: a.now.toISOString(), day: a.now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }), paused: s.settings.paused ? { at: s.settings.paused.at } : null, line: statusLine(s, a), jobs: a.jobs.map(({ agent, what, since }) => ({ agent, what, since })), meters: meters(s, a), agents: agentsNow(s, a),
    board: { decide, posts: [row("content").done, row("content").total], quotes: [row("sell").done, row("sell").total] },
    ticker: [...a.jobs.map((j) => ({ who: AGENTS.find((x) => x.id === j.agent)?.name ?? "Team", text: `${j.what} …` })), ...recentNotices(s, 6).map((n) => ({ who: n.source ? agentForActor(n.source)?.name ?? n.source : "Team", text: n.text }))].slice(0, 3),
    teams: rows, approvePosts: daysOn(s, s.today).filter((d) => d.status === "awaiting-owner").length, chat: (s.command?.chat ?? []).slice(-40) };
}
