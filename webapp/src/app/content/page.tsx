import Link from "next/link";
import { load } from "@/lib/store";
import { MakePicture } from "@/components/MakePicture";
import { ContentDayView } from "@/components/ContentDayView";
import { ContentLibrary } from "@/components/ContentLibrary";
import { ContentSchedule } from "@/components/ContentSchedule";
import { lineProduct } from "@/lib/content/lines";
import { contentSettings } from "@/lib/content/plan";
import { Head } from "@/components/ui";
import { dayFor, localDate, jobRunning } from "@/lib/content/day";
import { pickSummary } from "@/lib/content/footage";
import { platformById, LANGS } from "@/lib/agents/content";
import { dayCaption } from "@/lib/content/review";
import { candidates } from "@/lib/content/pick";
import { usable } from "@/lib/content/assets";
import { wayOut, whyFailed } from "@/lib/content/publish";
import { metaConfig } from "@/lib/meta/graph";

export const metadata = { title: "Content studio" };
export const dynamic = "force-dynamic";
const TABS = [["today", "Today"], ["library", "Library"], ["schedule", "Schedule"], ["quick", "Make a picture"]] as const;

export default async function Content({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const tab = (await searchParams).tab ?? "today", s = load(), day = dayFor(s, localDate()) ?? null, cfg = contentSettings(s);
  const captions: Record<string, { lang: string; text: string }[]> = {};
  if (day) for (const p of day.platforms) captions[p.platform] = day.langs.map((l) => ({ lang: LANGS.find((x) => x.id === l)?.name ?? l, text: dayCaption(day, lineProduct(day.line, s.products), l, platformById(p.platform)) })).filter((c) => c.text);
  const ready = !!metaConfig()?.pageId && !!process.env.PUBLIC_BASE_URL, ways = Object.fromEntries((day?.platforms ?? []).map((p) => [p.platform, wayOut(p.platform, { autoPost: cfg.autoPost, ready, test: day?.test })]));
  const stocked = !!day && usable(s.contentAssets ?? [], { line: day.line }).some((a) => a.kind !== "music"), shown = day && stocked ? { ...day, why: day.why.filter((w) => !/^(No usable photos or clips|Footage for this angle is missing)/.test(w)) } : day;   // true when the idea was made, not any more
  return (
    <div>
      <Head title="Content studio" actions={<nav className="chips" aria-label="Studio">{TABS.map(([id, name]) => <Link key={id} href={`/content?tab=${id}`} className="chip" aria-current={tab === id ? "page" : undefined}>{name}</Link>)}</nav>} how={<p>Every day the team picks one idea, cuts your own photos and clips for each platform, checks the result, and shows you the final version. Words use only facts from your price list and never show a price. Nothing goes out before your OK. At each posting time you get the file and its captions; Instagram and Facebook can post by themselves if you switch that on in the schedule.</p>}>One idea a day, from your own photos, ready for every platform.</Head>
      {tab === "today" && <ContentDayView day={shown} ways={ways} connected={ready} failed={day?.status === "failed" ? whyFailed(day.log) : undefined} captions={captions} job={!!jobRunning()} footage={day?.footage ? pickSummary(s, day) : undefined} />}
      {tab === "library" && <ContentLibrary assets={s.contentAssets ?? []} picks={day?.footage} dayStatus={day?.status} />}
      {tab === "schedule" && <ContentSchedule settings={{ ...cfg, telegram: undefined }} tokenSet={!!(process.env.TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_CONTENT_BOT_TOKEN)} paired={!!cfg.telegram?.chatId} pairCode={cfg.telegram?.pairCode} />}
      {tab === "quick" && <MakePicture photos={candidates(s.contentAssets ?? [], { line: "any" }).filter((a) => a.kind === "image").map(({ id, file, thumb, line, original }) => ({ id, file, thumb, line, original }))} />}
    </div>
  );
}
