/** When a letter leaves: on a working day there, between 9 and 16 o'clock of the reader. Pure. */
const ZONE: Record<string, string> = { "Saudi Arabia": "Asia/Riyadh", Turkey: "Europe/Istanbul", Germany: "Europe/Berlin", Lebanon: "Asia/Beirut", Iraq: "Asia/Baghdad", "United Arab Emirates": "Asia/Dubai", Netherlands: "Europe/Amsterdam", "South Korea": "Asia/Seoul", Japan: "Asia/Tokyo", Jordan: "Asia/Amman", Kuwait: "Asia/Kuwait", Qatar: "Asia/Qatar",
  France: "Europe/Paris", "United Kingdom": "Europe/London", Spain: "Europe/Madrid", Poland: "Europe/Warsaw", "United States": "America/New_York", Brazil: "America/Sao_Paulo", Egypt: "Africa/Cairo", Australia: "Australia/Sydney" };
/** Friday and Saturday are the weekend here. */
const FRIDAY = new Set(["Saudi Arabia", "Iraq", "Kuwait", "Qatar", "Jordan", "Egypt"]);
export const zoneOf = (country: string) => ZONE[country] ?? "Asia/Jakarta";
const MIN = 60_000, FROM = 9, TO = 16;
/** A letter waits at least this long, so the owner can stop it. */
export const UNDO_MIN = 10, APART = 12, A_DAY = 10;
export function local(at: Date, zone: string): { day: string; hour: number; clock: string; date: string } {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: zone, weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(at).map((x) => [x.type, x.value]));
  return { day: p.weekday, hour: +p.hour, clock: `${p.hour}:${p.minute}`, date: `${p.month}-${p.day}` };
}
export function officeHours(country: string, at: Date): boolean {
  const l = local(at, zoneOf(country)); if (["01-01", "12-25", "12-26"].includes(l.date) || l.hour < FROM || l.hour >= TO) return false;
  return FRIDAY.has(country) ? !["Fri", "Sat"].includes(l.day) : !["Sat", "Sun"].includes(l.day);
}
/** The next good moment: office hours there, 12 minutes away from every other letter, at most ten letters in 24 hours (a new address that writes more looks like spam). */
export function nextSlot(country: string, now: Date, taken: Date[], wait = UNDO_MIN): Date {
  const t = taken.map((x) => x.getTime()); let m = Math.ceil((now.getTime() + wait * MIN) / MIN) * MIN;
  for (let i = 0; i < 14 * 24 * 60; i++, m += MIN) if (officeHours(country, new Date(m)) && t.every((x) => Math.abs(x - m) >= APART * MIN) && t.filter((x) => m - x < 86_400_000 && x - m < 86_400_000).length < A_DAY) return new Date(m);
  return new Date(m);
}
