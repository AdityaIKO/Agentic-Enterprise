import { NextResponse } from "next/server";
import { load, transact } from "@/lib/store";
import { ensureBrief, extraPost, runEdit, decideDay, requestChanges, release, remake, brokenOf, markPosted, ownWords, planWords, sendAgain, localDate, dayFor, jobRunning } from "@/lib/content/day";
import { limited, clientKey } from "@/lib/office/limit";
import { isLine } from "@/lib/content/lines";
import { angleById, dayId, MAX_POSTS } from "@/lib/content/plan";
import { platformById, type PlatformId } from "@/lib/agents/content";
import { setFootage, clearFootage, pickSummary } from "@/lib/content/footage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const slotOf = (x: unknown) => { const n = Math.round(Number(x)); return n >= 1 && n <= MAX_POSTS ? n : 1; };

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams, date = q.get("date") ?? localDate(); const s = load();
  return NextResponse.json({ day: dayFor(s, date, slotOf(q.get("slot"))) ?? null, job: jobRunning() });
}

/** Owner actions on one post of a day (slot 1 to 5): new brief, one more post today, edit now, OK, changes, skip, let a held post go. OK and skip use the same governance as the Today page. */
export async function POST(req: Request) {
  const lim = limited(`content:${clientKey(req)}`, 20); if (!lim.ok) return NextResponse.json({ error: `Too many requests. Try again in ${Math.ceil(lim.retryInMs / 1000)} s.` }, { status: 429 });
  const b = (await req.json().catch(() => ({}))) as { action?: string; date?: string; line?: string; angle?: string; text?: string; ids?: string[]; first?: string; mode?: string; slot?: number; platform?: string; on?: boolean };
  const date = b.date ?? localDate(), slot = slotOf(b.slot), id = dayId(date, slot);
  try {
    switch (b.action) {
      case "brief": { const d = transact((s) => ensureBrief(s, date, { slot, force: true, line: isLine(b.line) ? b.line : undefined, angle: angleById(b.angle ?? "")?.id })); return NextResponse.json({ ok: true, day: d }); }
      case "extra": { const d = transact((s) => extraPost(s, { line: isLine(b.line) ? b.line : undefined, angle: angleById(b.angle ?? "")?.id })), busy = !!jobRunning(); if (!busy) void runEdit(d.id); return NextResponse.json({ ok: true, slot: d.slot, message: busy ? `Post ${d.slot} is planned. It is made as soon as the other edit is ready.` : `Post ${d.slot} is being made. It takes a few minutes.` }); }
      case "edit": { const d = transact((s) => ensureBrief(s, date, { slot })); if (jobRunning()) return NextResponse.json({ ok: false, error: "Another edit is running; it will continue after it." }); void runEdit(d.id); return NextResponse.json({ ok: true, message: "Editing started. It takes a few minutes." }); }
      case "remake": { const d = dayFor(load(), date, slot); if (!d || !brokenOf(d).length) return NextResponse.json({ error: "Nothing is broken here" }, { status: 400 }); if (jobRunning()) return NextResponse.json({ ok: false, error: "Another edit is running. Try again in a few minutes." }); void remake(d.id); return NextResponse.json({ ok: true, message: "Making them again. It takes a few minutes." }); }
      case "approve": transact((s) => decideDay(s, id, "approved")); return NextResponse.json({ ok: true, message: `Approved. ${planWords(load(), [id]) || "The files are under \"For you to post\"."}` });
      case "skip": transact((s) => decideDay(s, id, "skip")); return NextResponse.json({ ok: true, message: "Stopped. Nothing more of this post goes out." });
      case "release": { const pl = platformById(String(b.platform) as PlatformId); if (!pl) return NextResponse.json({ error: "unknown platform" }, { status: 400 }); transact((s) => release(s, id, pl.id)); return NextResponse.json({ ok: true, message: `${pl.name}: it goes out at its time, or in a minute if that has passed.` }); }
      case "again": { const pl = b.platform ? platformById(String(b.platform) as PlatformId) : undefined; if (b.platform && !pl) return NextResponse.json({ error: "unknown platform" }, { status: 400 }); const n = transact((s) => sendAgain(s, id, pl?.id)); return NextResponse.json({ ok: true, message: n === 1 ? "KCMAS sends it again within a minute, unless something else just went out there: then 15 minutes later." : `KCMAS sends ${n} posts again. On one account they go out 15 minutes apart.` }); }
      case "posted": { const pl = platformById(String(b.platform) as PlatformId); if (!pl) return NextResponse.json({ error: "unknown platform" }, { status: 400 }); transact((s) => markPosted(s, id, pl.id, b.on !== false)); return NextResponse.json({ ok: true }); }
      case "words": { const pl = platformById(String(b.platform) as PlatformId); if (!pl) return NextResponse.json({ error: "unknown platform" }, { status: 400 }); transact((s) => ownWords(s, id, pl.id, String(b.text ?? ""))); return NextResponse.json({ ok: true, message: b.text ? "Your text is saved and used for this post." : "The team's text is back." }); }
      case "changes": {
        const text = (b.text ?? "").trim().slice(0, 500); if (text.length < 3) return NextResponse.json({ error: "Say what should change" }, { status: 400 });
        const f = transact((s) => requestChanges(s, id, text)); void runEdit(id);
        return NextResponse.json({ ok: true, message: f.understood.length ? `Re-editing with: ${f.understood.join(", ")}.` : "Re-editing with a different opening shot. If you meant something else, upload the footage you want in the library." });
      }
      case "footage": {
        if (!Array.isArray(b.ids) || !b.ids.length) return NextResponse.json({ error: "Tick the photos and clips to use" }, { status: 400 });
        const r = transact((s) => setFootage(s, date, { slot, ids: b.ids!.map(String).slice(0, 60), first: b.first ? String(b.first) : undefined, mode: b.mode === "plus" ? "plus" : "only", by: "owner" }));
        return NextResponse.json({ ok: true, message: [r.switched, r.reopened ? "The version that was waiting is withdrawn." : "", pickSummary(load(), r.day, r.refused)].filter(Boolean).join(" ") });
      }
      case "footage-clear": transact((s) => clearFootage(s, date, "owner", slot)); return NextResponse.json({ ok: true, message: "The editor chooses the footage from the library again." });
      default: return NextResponse.json({ error: "unknown action" }, { status: 400 });
    }
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 400 }); }
}
