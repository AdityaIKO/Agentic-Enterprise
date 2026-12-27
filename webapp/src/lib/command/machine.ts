/** The computer KCMAS runs on: how much memory is free for more work. A Mac counts files it could drop at any time as used, so its own numbers are read
 *  (vm_stat); on Linux "available" says the same. Read at most every ten seconds. */
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";

export interface Memory { freeGb: number; totalGb: number }
const GB = 1024 ** 3;
/** Free, inactive, speculative and purgeable pages: what macOS hands out before it has to swap. */
export function macFree(text: string): number | null {
  const size = +(text.match(/page size of (\d+) bytes/)?.[1] ?? 0), n = (k: string) => +(text.match(new RegExp(`^${k}:\\s+(\\d+)`, "m"))?.[1] ?? 0);
  return size ? (n("Pages free") + n("Pages inactive") + n("Pages speculative") + n("Pages purgeable")) * size : null;
}
const g = globalThis as unknown as { __kcmasMem?: { at: number; v: Memory } };
export async function memory(): Promise<Memory> {
  const hit = g.__kcmasMem; if (hit && Date.now() - hit.at < 10000) return hit.v;
  const total = os.totalmem(); let free = os.freemem();
  try {
    if (process.platform === "darwin") free = macFree(await new Promise<string>((ok, no) => execFile("/usr/bin/vm_stat", { timeout: 3000 }, (e, out) => (e ? no(e) : ok(out))))) ?? free;
    else if (process.platform === "linux") free = +(fs.readFileSync("/proc/meminfo", "utf8").match(/MemAvailable:\s+(\d+)/)?.[1] ?? 0) * 1024 || free;
  } catch { /* the plain number will do */ }
  const v = { freeGb: Math.min(free, total) / GB, totalGb: total / GB }; g.__kcmasMem = { at: Date.now(), v }; return v;
}
