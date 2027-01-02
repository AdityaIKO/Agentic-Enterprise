/** Posts that are late: approved after their time, or the computer was closed at their time. They still go out by themselves as soon as it is open, in a
 *  shorter step than on a normal day, and the owner sees at what time. Pure: the clock in day.ts and the pages ask the same questions here. */
import type { Store } from "../types";
import type { PlatformId } from "../agents/content";
import { NET } from "./channels";
import type { ContentDay } from "./types";

/** Minutes between two posts in one place on a normal day, and when one is late; between two things on one Instagram or Facebook account; and when a post counts as late. */
export const APART_MIN = 90, LATE_APART_MIN = 45, ACCOUNT_MIN = 15, LATE_MIN = 30;
const MIN = 60000, pad = (n: number) => String(n).padStart(2, "0"), ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const daysBack = (date: string, n = 1) => { const d = new Date(`${date}T12:00:00`); d.setDate(d.getDate() - n); return ymd(d); };
/** The moment a post is meant to go out. */
export const dueAt = (d: Pick<ContentDay, "date" | "rush">, time: string) => (d.rush ? 0 : new Date(`${d.date}T${time}:00`).getTime());
export const isLate = (d: Pick<ContentDay, "date" | "rush">, time: string, ms: number) => ms - dueAt(d, time) >= LATE_MIN * MIN;
/** How long a post waits after the last one in the same place. */
export const apart = (d: Pick<ContentDay, "date" | "rush">, time: string, ms: number) => (isLate(d, time, ms) ? LATE_APART_MIN : APART_MIN) * MIN;
/** May it still go out by itself? The autopilot's posts today and the day after; what the owner said yes to himself, for three days after his yes. */
export function stillGoes(s: Pick<Store, "proposals">, d: Pick<ContentDay, "date" | "auto" | "proposalId">, today: string): boolean {
  if (d.date >= daysBack(today)) return true; if (d.auto) return false; const t = s.proposals?.find((p) => p.id === d.proposalId)?.decidedAt; return !!t && ymd(new Date(t)) >= daysBack(today, 3);
}
/** Older days first, and the first post of a day before the second. */
export const inOrder = (l: ContentDay[]) => [...l].sort((a, b) => a.date.localeCompare(b.date) || (a.slot ?? 1) - (b.slot ?? 1));

export interface Planned { dayId: string; date: string; slot: number; platform: PlatformId; at: number; late: boolean }
/** When each post that KCMAS uploads itself will go out, if the computer stays open: the rules of the clock, played forward minute by minute for a day and a half. */
export function timetable(s: Pick<Store, "contentDays" | "proposals">, now: number, auto: (p: PlatformId, d: ContentDay) => boolean): Planned[] {
  const all = s.contentDays ?? [], out: Planned[] = [], last = new Map<PlatformId, number>(), account = new Map<string, number>(), acc = (p: PlatformId) => (NET[p] === "meta" ? p.slice(0, 3) : ""), today = ymd(new Date(now));
  for (const x of all.slice(0, 12)) for (const [p, o] of Object.entries(x.published ?? {}) as [PlatformId, { t: string; error?: string; offline?: boolean }][]) { const t = Date.parse(o.t); if (!o.error) last.set(p, Math.max(t, last.get(p) ?? 0)); if (acc(p) && !o.offline) account.set(acc(p), Math.max(t, account.get(acc(p)) ?? 0)); }
  let open = inOrder(all.filter((x) => x.status === "approved" && stillGoes(s, x, today))).flatMap((d) => d.platforms.filter(({ platform: p }) => !d.packaged[p] && !d.held?.[p] && !d.handed?.[p] && auto(p, d)).map((p) => ({ d, ...p })));
  for (let t = now; open.length && t < now + 36 * 60 * MIN; t += MIN) open = open.filter(({ d, platform: p, time }) => {
    if (t < dueAt(d, time) || t - (last.get(p) ?? 0) < apart(d, time, t) || (acc(p) && t - (account.get(acc(p)) ?? 0) < ACCOUNT_MIN * MIN)) return true;
    last.set(p, t); if (acc(p)) account.set(acc(p), t); out.push({ dayId: d.id, date: d.date, slot: d.slot ?? 1, platform: p, at: t, late: isLate(d, time, t) }); return false;
  });
  return out;
}
/** 20:45, or "tomorrow 08:15". */
export const atClock = (ms: number, now: number) => { const d = new Date(ms), t = `${pad(d.getHours())}:${pad(d.getMinutes())}`; return ymd(d) === ymd(new Date(now)) ? t : `tomorrow ${t}`; };
/** What happens next, in one or two sentences, or nothing when nothing is planned. */
export function whenOut(l: Planned[], now: number): string {
  if (!l.length) return ""; const first = l[0].at, end = l.at(-1)!.at, soon = first - now < 2 * MIN ? "within a minute" : `at ${atClock(first, now)}`;
  return l.length === 1 ? `It goes out ${soon}.` : `The first one goes out ${soon}, the last one at about ${atClock(end, now)}. Keep the computer open until then.`;
}
