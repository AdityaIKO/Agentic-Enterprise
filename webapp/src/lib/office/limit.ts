/** Small sliding-window rate limit, pure. The app has no user login, so this only keeps a script or a stuck button from flooding the store. */
export function allow(stamps: number[], now: number, max = 12, windowMs = 60000): { ok: boolean; stamps: number[]; retryInMs: number } {
  const recent = stamps.filter((t) => now - t < windowMs);
  if (recent.length >= max) return { ok: false, stamps: recent, retryInMs: windowMs - (now - recent[0]) };
  return { ok: true, stamps: [...recent, now], retryInMs: 0 };
}
const g = globalThis as unknown as { __officeLimits?: Map<string, number[]> };
/** Per-key limiter kept in this server process. */
export function limited(key: string, max = 12): { ok: boolean; retryInMs: number } {
  const m = (g.__officeLimits ??= new Map()), r = allow(m.get(key) ?? [], Date.now(), max); m.set(key, r.stamps); return { ok: r.ok, retryInMs: r.retryInMs };
}
export const clientKey = (req: Request) => (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim().slice(0, 60);
