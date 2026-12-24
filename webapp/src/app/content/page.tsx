import Link from "next/link";
import { load } from "@/lib/store";
import { MakePicture } from "@/components/MakePicture";
import { ContentDayView } from "@/components/ContentDayView";
import { ContentLibrary } from "@/components/ContentLibrary";
import { ContentSchedule } from "@/components/ContentSchedule";
import { lineProduct } from "@/lib/content/lines";
import { contentSettings } from "@/lib/content/plan";
import { dayFor, localDate, jobRunning } from "@/lib/content/day";
import { pickSummary } from "@/lib/content/footage";
import { platformById, LANGS } from "@/lib/agents/content";
import { dayCaption } from "@/lib/content/review";
import { candidates } from "@/lib/content/pick";

export const dynamic = "force-dynamic";
const TABS = [["today", "Today's content"], ["library", "Library"], ["schedule", "Schedule"], ["quick", "Make a picture"]] as const;

export default async function Content({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const tab = (await searchParams).tab ?? "today", s = load(), day = dayFor(s, localDate()) ?? null, cfg = contentSettings(s);
  const captions: Record<string, { lang: string; text: string }[]> = {};
  if (day) for (const p of day.platforms) captions[p.platform] = day.langs.map((l) => ({ lang: LANGS.find((x) => x.id === l)?.name ?? l, text: dayCaption(day, lineProduct(day.line, s.products), l, platformById(p.platform)) })).filter((c) => c.text);
  return (
    <div>
      <h2>Content studio</h2>
      <p className="lead">Every day the team picks one idea, edits your own photos and clips for each platform, reviews the result and sends you the final version. You decide: OK, change, or skip. Nothing is posted by the app; at each posting time you get the file and its captions to post yourself. Text uses only your verified claims and never shows prices.</p>
      <div className="row" style={{ margin: "8px 0 4px" }}>{TABS.map(([id, name]) => <Link key={id} href={`/content?tab=${id}`} className={"btn" + (tab === id ? "" : " alt")}>{name}</Link>)}</div>
      {tab === "today" && <ContentDayView day={day} captions={captions} job={!!jobRunning()} footage={day?.footage ? pickSummary(s, day) : undefined} />}
      {tab === "library" && <ContentLibrary assets={s.contentAssets ?? []} picks={day?.footage} dayStatus={day?.status} />}
      {tab === "schedule" && <ContentSchedule settings={{ ...cfg, telegram: undefined }} tokenSet={!!(process.env.TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_CONTENT_BOT_TOKEN)} paired={!!cfg.telegram?.chatId} pairCode={cfg.telegram?.pairCode} />}
      {tab === "quick" && <MakePicture photos={candidates(s.contentAssets ?? [], { line: "any" }).filter((a) => a.kind === "image").map(({ id, file, thumb, line, original }) => ({ id, file, thumb, line, original }))} />}
    </div>
  );
}
