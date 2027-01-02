/** The studio office: who is on the content team, what each of them does at this moment, and what the studio remembers. Built from recorded data and running work,
 *  like the first page's office; nothing here changes the store. Pure. */
import type { Store } from "../types";
import { LANGS, platformById } from "../agents/content";
import type { Mood } from "../command/state";
import type { Job } from "../command/jobs";
import { handDue } from "./byhand";
import { runway, wishes, restDays, NETWORK, network } from "./covers";
import { contentSettings, daysOn } from "./plan";
import { recentPosts, SHOT_DAYS, type Past } from "./recall";
import { mislabelled } from "./scenes";
import { atClock, type Planned } from "./late";
import type { ContentDay } from "./types";

export interface Expert { id: string; name: string; role: string; ai: boolean; logs: string[]; href: string }
export const CREW: Expert[] = [
  { id: "idea", name: "Idea maker", role: "Reads what was posted, what buyers ask and what the pictures show, then decides the next post and its headline", ai: true, logs: ["Idea maker", "Marketing"], href: "/content" },
  { id: "eye", name: "Picture expert", role: "Looks at every photo and clip once, writes down what is really in it and which seconds are good", ai: true, logs: ["Picture expert"], href: "/content?tab=library" },
  { id: "director", name: "Creative director", role: "Looks at the finished post last: does the picture show what the words say, would you be proud of it? If not, it goes back", ai: true, logs: ["Supervisor"], href: "/content" },
  { id: "writer", name: "Copywriter", role: "Writes the captions in all your languages, with the hashtags for every social media", ai: true, logs: ["Copywriter"], href: "/content?tab=post" },
  { id: "linguist", name: "Linguist", role: "Reads Arabic, Turkish, German and the others like a native speaker and corrects them", ai: true, logs: ["Linguist"], href: "/content" },
  { id: "memory", name: "Memory", role: "Remembers every cover, clip and headline, so nothing comes back too soon", ai: false, logs: [], href: "/content#memory" },
  { id: "editor", name: "Editor", role: "Cuts videos and pictures from your own footage, one for every social media", ai: false, logs: ["Editor"], href: "/content" },
  { id: "guard", name: "Fact checker", role: "No price, no claim you cannot prove, no word a network forbids, and your logo is there", ai: false, logs: [], href: "/content" },
  { id: "publisher", name: "Publisher", role: "Uploads at the right time, looks whether the post is really there, and hands you what has to be posted by hand", ai: false, logs: ["Asset manager"], href: "/content?tab=post" },
];
export interface ExpertNow { id: string; name: string; role: string; mood: Mood; note: string; href: string; more?: string[] }
export interface Remembered { posts: Past[]; rest: number; shotDays: number; left: { net: string; left: number; days: number; rest: number } | null; wishes: { name: string; missing: string[] }[]; differs: number; unseen: number; seen: number }
export interface StudioState { at: string; line: string; busy: boolean; agents: ExpertNow[]; board: { n: string; label: string; bar?: number | null; hot?: boolean }[]; memory: Remembered }
/** What is running, from outside the store. who: the expert the edit is with now. */
export interface Running { now: Date; jobs: Job[]; edit: { dayId: string; since: number; who?: string } | null; canSee: boolean; canWrite: boolean; plan?: Planned[] /* what goes out by itself, and when (late.ts) */ }

const n_ = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`, cut = (t: string, n = 110) => (t.length > n ? `${t.slice(0, n).replace(/\s+\S*$/, "")} …` : t), postNo = (d: ContentDay) => `Post ${d.slot ?? 1}`;
export function remembered(s: Store, date: string): Remembered {
  const cfg = contentSettings(s), files = (s.contentAssets ?? []).filter((a) => a.kind !== "music" && !a.archived && a.rights && a.quality.level !== "bad");
  return { posts: recentPosts(s, date), rest: restDays(s), shotDays: SHOT_DAYS, left: runway(s, cfg.platforms, cfg.perDay, date), wishes: wishes(s).map(({ name, missing }) => ({ name, missing })), differs: files.filter(mislabelled).length, unseen: files.filter((a) => !a.sight).length, seen: files.filter((a) => a.sight).length };
}
export function studioState(s: Store, date: string, r: Running): StudioState {
  const cfg = contentSettings(s), days = daysOn(s, date), m = remembered(s, date), job = (id: string) => r.jobs.find((j) => j.desk === id), wait = days.filter((d) => d.status === "awaiting-owner"), held = days.reduce((n, d) => n + Object.keys(d.held ?? {}).length, 0), hand = days.reduce((n, d) => n + handDue(d), 0), sending = days.some((d) => Object.values(d.published ?? {}).some((o) => o?.sending));
  const editing = days.find((d) => d.id === r.edit?.dayId), logs = [...days].reverse().concat((s.contentDays ?? []).filter((d) => d.date < date).slice(0, 4)), last = (names: string[]) => { for (const d of logs) for (let i = d.log.length - 1; i >= 0; i--) if (names.includes(d.log[i].who)) return `${d.date === date ? postNo(d) : "Yesterday or before"}: ${d.log[i].text}`; return ""; };
  const low = m.left && m.left.days < (m.left.rest || 3), want = m.wishes[0], langs = (cfg.postLangs?.length ? cfg.postLangs : days[0]?.post ?? []).map((l) => LANGS.find((x) => x.id === l)?.name.replace(/.*\((.*)\)/, "$1") ?? l).join(", ");
  const say: Record<string, { mood?: Mood; note: string }> = {
    idea: { note: days.filter((d) => d.idea).map((d) => `${postNo(d)}: ${d.idea!.why || d.title}`)[0] || last(["Idea maker", "Marketing"]) || `The next idea comes at ${cfg.briefTime}` },
    eye: low ? { mood: "waiting", note: want ? `Needs new pictures: ${want.missing[0]} (${want.name})` : `Your pictures last ${n_(m.left!.days, "day")}. Please add new ones` } : { note: m.unseen ? (r.canSee ? `${n_(m.unseen, "file")} still to look at` : `${n_(m.unseen, "file")} not looked at: no model that reads pictures`) : m.seen ? `Knows all ${m.seen} photos and clips` : "The library is empty" },
    director: wait.length ? { mood: "waiting", note: `${wait.map(postNo).join(" and ")} ${wait.length === 1 ? "waits" : "wait"} for your OK` } : held ? { mood: "waiting", note: `${n_(held, "post")} held back: please look` } : { note: last(["Supervisor"]) || "Nothing to judge yet" },
    writer: { note: r.canWrite ? last(["Copywriter"]) || "Writes as soon as an idea is chosen" : "Uses the fixed sentences: no language model is on" }, linguist: { note: langs ? `Reads ${langs}` : "Reads every caption before it goes out" },
    memory: { note: m.posts.length ? `Remembers ${n_(m.posts.length, "post")} of the last two weeks${m.left ? `, ${m.left.left} pictures were never first on ${m.left.net}` : ""}` : "Nothing posted yet" },
    editor: { note: last(["Editor"]) || `Starts at ${cfg.editTime}` }, guard: { note: guardNote(days) }, publisher: hand ? { mood: "waiting", note: `${n_(hand, "post")} for you to upload by hand` } : { note: nextOut(days, r.now, r.plan) || last(["Asset manager"]) || "Nothing to send yet" },
  };
  const agents = CREW.map((x): ExpertNow => {
    const base = { id: x.id, name: x.name, role: x.role, href: x.href, more: [x.ai ? "Thinks with your AI plan" : "Works by fixed rules"] }, j = job(x.id); if (j) return { ...base, mood: "working", note: j.what };
    if (r.edit && (r.edit.who ?? "editor") === x.id) return { ...base, mood: "working", note: WORK[x.id] ? `${editing ? `${postNo(editing)}: ` : ""}${WORK[x.id]}` : "Working" }; if (x.id === "publisher" && sending) return { ...base, mood: "working", note: "Uploading now" };
    const y = say[x.id]; if (y.mood) return { ...base, mood: y.mood, note: cut(y.note) }; return { ...base, mood: s.settings.paused ? "paused" : "idle", note: s.settings.paused ? "Paused by you" : cut(y.note) };
  });
  const total = days.reduce((n, d) => n + (d.status === "skipped" ? 0 : d.platforms.length), 0), out = days.reduce((n, d) => n + d.platforms.filter((p) => d.packaged[p.platform]).length, 0), busy = agents.filter((a) => a.mood === "working"), waits = agents.filter((a) => a.mood === "waiting");
  return { at: r.now.toISOString(), busy: busy.length > 0, agents, memory: m, board: [{ n: `${out}/${total}`, label: "posts out today", bar: total ? out / total : 0 }, { n: String(m.left?.left ?? m.seen), label: "pictures still new", hot: !!low }, { n: m.left ? String(Math.min(99, m.left.days)) : "0", label: "days they last", hot: !!low }],
    line: s.settings.paused ? "Paused. Nothing new starts until you press Go on." : busy.length ? `${busy.map((a) => a.name).join(" and ")} ${busy.length === 1 ? "is" : "are"} working.` : waits.length ? `${waits.map((a) => a.name).join(" and ")} ${waits.length === 1 ? "needs" : "need"} you.` : "Everything for now is done." };
}
const WORK: Record<string, string> = { eye: "looks at the new pictures", idea: "chooses the idea", writer: "writes the texts", editor: "cuts the videos and pictures", director: "looks at the finished post" };
function guardNote(days: ContentDay[]): string {
  const v = days.map((d) => d.versions.find((x) => x.id === d.chosen)).filter((x) => !!x), bad = v.flatMap((x) => x!.reviews.filter((r) => ["Compliance", "Marketing", "Brand"].includes(r.role)).flatMap((r) => r.checks.filter((c) => !c.ok && c.level === "fail").map((c) => c.note)));
  return !v.length ? "Checks every post before it goes out" : bad.length ? bad[0] : `${n_(v.length, "post")} of today checked, nothing wrong`;
}
export function nextOut(days: ContentDay[], now: Date, plan?: Planned[]): string {
  if (plan?.length) return `Next: ${platformById(plan[0].platform).name} ${plan[0].at - now.getTime() < 90000 ? "in a minute" : `at ${atClock(plan[0].at, now.getTime())}`}${plan.length > 1 ? `, then ${plan.length - 1} more until ${atClock(plan.at(-1)!.at, now.getTime())}` : ""}`;
  const hm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`, x = days.filter((d) => d.status === "approved").flatMap((d) => d.platforms.filter((p) => !d.packaged[p.platform] && !d.held?.[p.platform]).map((p) => ({ ...p, d }))).sort((a, b) => a.time.localeCompare(b.time))[0];
  return x ? `Next: ${platformById(x.platform).name} at ${x.time}${x.time < hm ? " (in a few minutes)" : ""}` : "";
}
export const netName = (p: Parameters<typeof network>[0]) => NETWORK[network(p)] ?? p;
