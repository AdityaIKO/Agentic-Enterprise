/** The line between the main office and the content studio: what the owner tells the Orchestrator about posts is passed to the content team and done there.
 *  His own words are his OK, so they are read by fixed rules here, not by a model: an order counts only when he plainly says it himself. A post that fails a
 *  required check is never let go this way; he looks at it first. Quotes, letters, orders and money are not touched here. */
import type { Store } from "../types";
import { platformById } from "../agents/content";
import { againOf, decideDay, localDate, log, outlet, plannedOut, planWords, sendAgain } from "./day";
import { atClock, daysBack } from "./late";
import { contentSettings, daysOn } from "./plan";
import { wayOut } from "./publish";
import { renderOf } from "./covers";
import { holds, langsOf } from "./review";
import type { ContentDay } from "./types";

const UP = /\b(?:upload|publish|unggah(?:kan)?|terbitkan)\b|\bpost(?:ing)?(?:kan)?\s+(?:it|them|this|these|those|all|both|now|today'?s|the|everything|sekarang|semua|konten)\b|\b(?:send|get|push)\s+(?:it|them|the posts?|everything)\s+(?:out|online|live)\b|\b(?:approve|ok(?:ay)?|setujui)\b.{0,30}\b(?:posts?|postingan|content|konten|videos?|reels?|pack)\b/i;
const HALT = /\b(?:stop|skip|cancel|hold back|don'?t (?:post|upload|publish)|do not (?:post|upload|publish)|jangan (?:di)?(?:posting|post|upload|unggah)|batal(?:kan)?)\b/i;
const ASKING = /^\W*(?:did|does|do(?! not\b)|is|are|was|were|when|why|what|which|who|how|has|have|will|should|apakah|kapan|kenapa|mengapa|berapa|apa|sudah)\b/i, NOT = /\b(?:don'?t|do not|never|not yet|stop|cancel|skip|jangan|belum|batal(?:kan)?)\b/i, SELF = /\b(?:myself|my self|by hand|manually|sendiri)\b|\bI(?:'ll|'ve| will| have| did| already)\b/i;
const POSTS = /\b(?:posts?|postingan|content|konten|videos?|reels?|stor(?:y|ies)|pack)\b/i, OTHER = /\b(?:quotes?|quotations?|orders?|invoices?|letters?|outreach|po|pr-\w+|suppliers?|prices?|buyers?|payments?|money|proposals?)\b/i, FILES = /\b(?:photos?|pictures?|foto|clips?|files?|footage|documents?|library)\b/i;
const parts = (t: string) => t.replace(/[“”]/g, '"').split(/(?<=[.!?\n])\s+/).map((x) => x.trim()).filter(Boolean);
/** Does he plainly tell the team to upload the posts? */
export const saysUpload = (text: string) => parts(text).some((x) => UP.test(x) && !ASKING.test(x) && !NOT.test(x) && !SELF.test(x) && !OTHER.test(x) && !(FILES.test(x) && !POSTS.test(x)));
/** Does he plainly tell it to keep posts back? */
export const saysStop = (text: string) => parts(text).some((x) => HALT.test(x) && !ASKING.test(x) && !OTHER.test(x) && (POSTS.test(x) || /\b(?:post|upload|publish|unggah)/i.test(x)));
export const SHALL = "Shall the content team upload the finished posts now? Say yes, or say which post.";
/** A yes to a question about posts. */
export const saysYes = (text: string, asked?: string) => /^\W*(?:yes|yep|yeah|ok(?:ay|e)?|sure|go(?: ahead| on)?|do it|please(?: do)?|ya|iya|boleh|silakan|lakukan)\b/i.test(text) && !NOT.test(text) && !OTHER.test(text) && !!asked && /\?/.test(asked) && /\b(?:upload|post|publish)/i.test(asked);
/** Which post he means: 1 to 5, or none for all. */
export function whichPost(t: string): number | undefined { const n = t.match(/\bpost(?:ingan)?\s*(?:no\.?|nr\.?|number|nomor|#)?\s*([1-5])\b(?!\s*(?:videos?|posts?|pictures?|photos?|reels?|stories|times|more))/i)?.[1]; return n ? +n : /\b(?:first|pertama)\s+post\b|\bpost(?:ingan)?\s+pertama\b/i.test(t) ? 1 : /\b(?:second|kedua)\s+post\b|\bpost(?:ingan)?\s+kedua\b/i.test(t) ? 2 : undefined; }
export const wantsNow = (t: string) => /\b(?:now|right away|immediately|at once|straight away|asap|sekarang|langsung|segera)\b/i.test(t);

const list = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`), pn = (p: Parameters<typeof platformById>[0]) => platformById(p).name;
const name = (d: ContentDay, today: string) => `${d.date < today ? "Yesterday's post" : "Post"} ${d.slot ?? 1}`;
/** Today's posts, and those of yesterday that are not finished. */
const open = (s: Store, today: string) => [...daysOn(s, daysBack(today)).filter((d) => ["awaiting-owner", "approved"].includes(d.status) || againOf(d).length), ...daysOn(s, today)];
const way = (s: Store) => { const cfg = contentSettings(s), ready = outlet.connections(); return (d: ContentDay, p: Parameters<typeof wayOut>[0]) => wayOut(p, { autoPost: cfg.autoPost, ready, test: d.test }); };
const out = (d: ContentDay) => d.platforms.filter((p) => { const o = d.published?.[p.platform]; return (!!o && !o.error && !o.sending) || !!d.handed?.[p.platform]; });

/** "Upload it": his OK for what is finished, another try for what did not go out, and a plain answer about the rest. */
export function uploadOrder(s: Store, text: string, slot?: number, now = outlet.now()): { said: string; links: string[] } {
  const cfg = contentSettings(s), today = localDate(new Date(now)), days = open(s, today).filter((d) => !slot || (d.date === today && (d.slot ?? 1) === slot)), w = way(s), rush = wantsNow(text), links = new Set(["/content"]);
  if (!cfg.on) return { said: "Not uploaded: the daily posts are switched off. Turn them on under Content, Schedule.", links: ["/content"] }; if (s.settings.paused) return { said: "Not uploaded: the team is paused. Press Go on first, then tell me again.", links: [] };
  if (!days.length) return { said: slot ? `Not uploaded: there is no post ${slot} today.` : "Not uploaded: no post has been made today yet.", links: ["/content"] };
  const yes: string[] = [], was: string[] = [], making: string[] = [], over: string[] = [], bad: string[] = [], ids: string[] = []; let again = 0;
  for (const d of days) {
    const n = name(d, today), note = () => log(d, "Supervisor", `Your order from the main office: "${text.replace(/\s+/g, " ").slice(0, 90)}"`);
    if (d.status === "awaiting-owner") {
      const v = d.versions.find((x) => x.id === d.chosen), h = v ? holds(v, langsOf(d)) : { all: "there is no finished version", held: {} };
      if (h.all) { bad.push(`${n} is not uploaded: ${h.all.replace(/\.$/, "")}. Look at it, and press "OK to post" there if you want it anyway.`); continue; }
      note(); decideDay(s, d.id, "approved"); yes.push(n); ids.push(d.id); if (Object.keys(h.held).length) { d.held = h.held; bad.push(`${n}: ${list((Object.keys(h.held) as never[]).map(pn))} held back (${Object.values(h.held)[0]}). Look at it first.`); }
    } else if (d.status === "approved") { note(); was.push(n); ids.push(d.id); if (d.held) bad.push(`${n}: ${list((Object.keys(d.held) as never[]).map(pn))} held back (${Object.values(d.held)[0]}). Look at it first.`); }
    else if (["brief", "editing", "changes", "failed", "in-review"].includes(d.status)) { making.push(n); continue; } else if (d.status === "done" && !againOf(d, now).length) over.push(n);
    if (rush && d.status === "approved") d.rush = true;
    const l = againOf(d, now); if (l.length) { if (d.status === "done") note(); again += sendAgain(s, d.id); }
  }
  const plan = plannedOut(s, now).filter((x) => ids.includes(x.dayId)), hand = [...new Set(days.filter((d) => ids.includes(d.id)).flatMap((d) => d.platforms.map((p) => p.platform).filter((p) => w(d, p) !== "auto" && renderOf(d, p)?.file && !d.handed?.[p] && !d.held?.[p])))]; if (hand.length) links.add("/content?tab=post");
  const said = [yes.length ? `${list(yes)} ${yes.length > 1 ? "have" : "has"} your OK now.` : "", was.length ? `${list(was)} had your OK already.` : "", plan.length ? `The content team uploads ${plan.length} ${plan.length === 1 ? "file" : "files"}. ${planWords(s, ids, now)}` : ids.length && !again ? "Nothing more goes out by itself for it." : "", again ? `${again} ${again === 1 ? "upload that did not work is" : "uploads that did not work are"} tried again, 15 minutes apart on one account.` : "",
    plan.length && plan[0].at - now > 30 * 60000 && !rush ? 'If you do not want to wait for the planned times, say "upload them now".' : "", ...bad, making.length ? `${list(making)} ${making.length > 1 ? "are" : "is"} still being made and will ask for your OK.` : "", over.length && !ids.length && !again ? `${list(over)} ${over.length > 1 ? "are" : "is"} finished already.` : "", hand.length ? `You upload yourself: ${list(hand.map(pn))}. The files and texts are ready.` : ""].filter(Boolean).join(" ");
  return { said: yes.length || was.length || again || over.length ? said : `Not uploaded. ${said}`, links: [...links] };
}
/** "Do not post it": nothing more of it goes out. */
export function stopOrder(s: Store, slot?: number, now = outlet.now()): { said: string; links: string[] } {
  const today = localDate(new Date(now)), days = open(s, today).filter((d) => !slot || (d.date === today && (d.slot ?? 1) === slot)).filter((d) => !["done", "skipped"].includes(d.status)); if (!days.length) return { said: "Nothing to stop: no post is waiting to go out.", links: ["/content"] };
  const said = days.map((d) => { const n = out(d).length; decideDay(s, d.id, "skip"); return `${name(d, today)}${n ? ` (${n} ${n === 1 ? "file is" : "files are"} out already)` : ""}`; }); return { said: `Stopped: ${list(said)}. Nothing more of ${days.length > 1 ? "them" : "it"} goes out.`, links: ["/content"] };
}
/** The posts in plain words, for the Orchestrator. */
export function postsWords(s: Store, now = outlet.now()): string[] {
  const today = localDate(new Date(now)), plan = plannedOut(s, now), w = way(s), STATE: Record<string, string> = { brief: "idea ready, not edited yet", editing: "being edited", "in-review": "being checked", "awaiting-owner": "finished, waits for the owner's OK", approved: "has the owner's OK", changes: "being changed", skipped: "stopped", done: "finished", failed: "the edit failed" };
  return open(s, today).map((d) => { const next = plan.filter((x) => x.dayId === d.id), gone = out(d), wrong = d.platforms.filter((p) => d.published?.[p.platform]?.error), hand = d.platforms.filter((p) => w(d, p.platform) !== "auto" && !d.handed?.[p.platform] && ["approved", "done"].includes(d.status));
    return [`${name(d, today)} (${d.title}): ${STATE[d.status] ?? d.status}`, gone.length ? `out: ${gone.map((p) => pn(p.platform)).join(", ")}` : "", next.length ? `goes out by itself: ${next.map((x) => `${pn(x.platform)} ${atClock(x.at, now)}`).join(", ")}` : "", d.held ? `held back: ${Object.entries(d.held).map(([p, y]) => `${pn(p as never)} (${y})`).join(", ")}` : "", wrong.length ? `not out: ${wrong.map((p) => `${pn(p.platform)} (${d.published![p.platform]!.retry ? "tried again by itself" : "could not be posted"})`).join(", ")}` : "", hand.length ? `the owner uploads by hand: ${hand.map((p) => pn(p.platform)).join(", ")}` : ""].filter(Boolean).join("; "); });
}
