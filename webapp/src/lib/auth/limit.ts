/** Counts tries in memory, so nobody can guess passwords all day. A restart forgets the counts; the waiting times are short anyway. */
const g = globalThis as unknown as { __kcTries?: Map<string, number[]> };
const tries: Map<string, number[]> = (g.__kcTries ??= new Map());
/** Notes one try. Returns 0 when it is allowed, or the seconds to wait. A refused try is not counted, so waiting always helps. */
export function hit(key: string, max: number, windowSec: number, at = Date.now()): number {
  const from = at - windowSec * 1000, list = (tries.get(key) ?? []).filter((t) => t > from);
  if (list.length >= max) { tries.set(key, list); return Math.max(1, Math.ceil((list[list.length - max] + windowSec * 1000 - at) / 1000)); }
  if (tries.size > 5000) for (const [k, l] of tries) if ((l.at(-1) ?? 0) < at - 3600_000 || tries.size > 20000) tries.delete(k);
  list.push(at); tries.set(key, list); return 0;
}
export const forgive = (key: string) => { tries.delete(key); };
export const forgetTries = () => tries.clear();
export const waitWords = (sec: number) => (sec < 90 ? "a minute" : `${Math.ceil(sec / 60)} minutes`);
