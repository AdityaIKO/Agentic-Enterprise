import Link from "next/link";
import { load } from "@/lib/store";
import { MakePicture } from "@/components/MakePicture";
import { ContentDayView, type Words } from "@/components/ContentDayView";
import { StudioOffice } from "@/components/StudioOffice";
import { studioNow } from "@/lib/content/studio-now";
import { wishes } from "@/lib/content/covers";
import { ContentLibrary } from "@/components/ContentLibrary";
import { ContentSchedule } from "@/components/ContentSchedule";
import { lineProduct } from "@/lib/content/lines";
import { contentSettings, MAX_POSTS } from "@/lib/content/plan";
import { forOwner } from "@/lib/content/byhand";
import { outLoud } from "@/lib/content/hush";
import { runway } from "@/lib/content/covers";
import { Head } from "@/components/ui";
import { againOf, captionsFor, dayFor, daysOn, handList, localDate, jobRunning, plannedOut } from "@/lib/content/day";
import { atClock, daysBack, whenOut } from "@/lib/content/late";
import { Yesterday } from "@/components/Yesterday";
import { HandPosts } from "@/components/HandPosts";
import { AutoBox } from "@/components/AutoBox";
import { autoHelp, whoPosts } from "@/lib/content/autohelp";
import { NET } from "@/lib/content/channels";
import { connections, linkedinDaysLeft } from "@/lib/content/social";
import { pickSummary } from "@/lib/content/footage";
import { platformById, LANGS } from "@/lib/agents/content";
import { dayCaption } from "@/lib/content/review";
import { candidates } from "@/lib/content/pick";
import { usable } from "@/lib/content/assets";
import { wayOut, whyFailed } from "@/lib/content/publish";

export const metadata = { title: "Content studio" };
export const dynamic = "force-dynamic";
const TABS = [["today", "Today"], ["post", "For you to post"], ["library", "Library"], ["schedule", "Schedule"], ["quick", "Make a picture"]] as const;

export default async function Content({ searchParams }: { searchParams: Promise<{ tab?: string; post?: string }> }) {
  const { tab = "today", post } = await searchParams, s = load(), cfg = contentSettings(s), today = localDate(), all = daysOn(s, today), wait = all.find((d) => d.status === "awaiting-owner" || d.status === "failed");
  const asked = Number(post), slot = asked >= 1 && asked <= MAX_POSTS ? Math.round(asked) : wait?.slot ?? 1, day = dayFor(s, today, slot) ?? null, posts = Array.from({ length: Math.max(cfg.perDay, ...all.map((d) => d.slot ?? 1)) }, (_, i) => { const d = dayFor(s, today, i + 1); return { slot: i + 1, title: d?.title, status: d?.status, picks: d?.footage }; });
  const captions: Record<string, Words[]> = {};
  if (day) for (const p of day.platforms) captions[p.platform] = captionsFor(s, day, p.platform).map((c) => ({ lang: c.name, text: c.text, ...(c.tags ? { tags: c.tags } : {}) }));
  const ready = connections(), ways = Object.fromEntries((day?.platforms ?? []).map((p) => [p.platform, wayOut(p.platform, { autoPost: cfg.autoPost, ready, test: day?.test })])), help = autoHelp(cfg, ready), clock = Date.now(), plan = plannedOut(s, clock).filter((x) => x.dayId === day?.id), who = Object.fromEntries((day?.platforms ?? []).map((p) => { const w = ways[p.platform], given = w === "auto" && !!day!.packaged[p.platform] && !day!.published?.[p.platform], next = plan.find((x) => x.platform === p.platform), at = next ? atClock(next.at, clock) : "", late = next && at !== p.time;
    return [p.platform, { ...(given ? { text: "you post this one: it was ready before the connection" } : late ? { text: next.at - clock < 90000 ? "KCMAS posts it in a minute" : `KCMAS posts it at about ${at}` } : whoPosts(p.platform, w, help, day!.test)), hand: forOwner(day!, p.platform, w), done: day!.handed?.[p.platform] }]; }));
  const stocked = !!day && usable(s.contentAssets ?? [], { line: day.line }).some((a) => a.kind !== "music"), shown = day && stocked ? { ...day, why: day.why.filter((w) => !/^(No usable photos or clips|Footage for this angle is missing)/.test(w)) } : day;   // true when the idea was made, not any more
  const loud = outLoud(s), hand = handList(s), due = hand.filter((x) => x.due && !x.done).length, words = Object.fromEntries(tab === "post" ? hand.map((x) => { const d = s.contentDays!.find((y) => y.id === x.dayId)!; return [`${x.dayId}:${x.platform}`, captionsFor(s, d, x.platform).map((c) => ({ lang: c.name, text: c.text, ...(c.tags ? { tags: c.tags } : {}) }))]; }) : []);
  const old = tab === "today" ? daysOn(s, daysBack(today)).filter((d) => d.status === "awaiting-owner").map((d) => { const r = d.versions.find((v) => v.id === d.chosen)?.renders.filter((x) => x.file) ?? [], m = r.find((x) => x.kind === "video") ?? r[0]; return { date: d.date, slot: d.slot ?? 1, title: d.title, file: m?.file, thumb: m?.thumb, kind: m?.kind }; }) : [];
  return (
    <div>
      <Head title="Content studio" actions={<nav className="chips" aria-label="Studio">{TABS.map(([id, name]) => <Link key={id} href={`/content?tab=${id}`} className="chip" aria-current={tab === id ? "page" : undefined}>{name}{id === "post" && due > 0 && <span className="count">{due}</span>}</Link>)}</nav>} how={<p>Every day the team picks one idea for each post, cuts your own photos and clips for every platform and checks the result. Words use only facts from your price list and never show a price. With the autopilot on, what passes every required check goes out by itself; without it, everything waits for your OK. Where KCMAS cannot upload, you get the finished file and its captions at the posting time.</p>}>{cfg.perDay > 1 ? "Two different posts a day" : "One post a day"}, from your own photos and clips, cut for every platform.</Head>
      {tab === "today" && <StudioOffice start={studioNow()} />}
      {old.length > 0 && <Yesterday list={old} />}
      {tab === "today" && <ContentDayView key={slot} planned={whenOut(plan, clock)} again={day ? againOf(day) : []} covers={cfg.autopilot ? runway(s, cfg.platforms, cfg.perDay, today) : null} day={shown} slot={slot} posts={posts} autopilot={!!cfg.autopilot} linkedinDays={linkedinDaysLeft()} ways={ways} who={who} help={help} more={posts.length < MAX_POSTS} connected={ready} failed={day?.status === "failed" ? whyFailed(day.log) : undefined} captions={captions} job={!!jobRunning()} footage={day?.footage ? pickSummary(s, day) : undefined} />}
      {tab === "today" && loud.length > 0 && <details className="card more"><summary>{loud.length} {loud.length === 1 ? "video is" : "videos are"} online with sound</summary><p className="mute">They went out before all videos were made silent. Listen to them. If somebody speaks or music plays that is not yours, delete the post in the app; KCMAS cannot change the sound of a post that is online.</p><ul className="tight">{loud.map((x) => <li key={x.id}>{x.date}, {x.name}, {x.music ? "music from your library" : "the clip's own sound"}: {x.url ? <a href={x.url} target="_blank" rel="noreferrer noopener">{x.title}</a> : x.title}</li>)}</ul></details>}
      {tab === "post" && <AutoBox list={help} autopilot={!!cfg.autopilot} hand={cfg.platforms.filter((p) => !NET[p] || (NET[p] === "linkedin" && !ready.linkedin)).map((p) => platformById(p).name)} />}
      {tab === "post" && <HandPosts list={hand} captions={words} waiting={all.some((d) => ["brief", "editing", "changes"].includes(d.status)) ? "Today's posts are still being made. They appear here as soon as they are ready." : all.some((d) => d.status === "awaiting-owner") ? "Today's posts wait for your OK under Today. After that the files are here." : undefined} />}
      {tab === "library" && <ContentLibrary assets={s.contentAssets ?? []} posts={posts} wishes={wishes(s).map(({ name, missing }) => ({ name, missing }))} />}
      {tab === "schedule" && <ContentSchedule settings={{ ...cfg, telegram: undefined }} connected={ready} tokenSet={!!(process.env.TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_CONTENT_BOT_TOKEN)} paired={!!cfg.telegram?.chatId} pairCode={cfg.telegram?.pairCode} />}
      {tab === "quick" && <MakePicture photos={candidates(s.contentAssets ?? [], { line: "any" }).filter((a) => a.kind === "image").map(({ id, file, thumb, line, original }) => ({ id, file, thumb, line, original }))} />}
    </div>
  );
}
