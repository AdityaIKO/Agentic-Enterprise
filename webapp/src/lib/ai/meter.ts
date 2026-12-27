/** Where the AI use goes, by kind of work and by day, for the Evaluation page. Kept in a file next to the data, so a restart does not lose the day.
 *  Weight is what a call would cost at list price: on the plan nobody is billed for it, but it is the fairest measure of how much of the limit a call uses. */
import fs from "node:fs";
import path from "node:path";
import type { AiCall } from "./gateway";
import { jobOf } from "../command/jobs";

export interface Tallied { calls: number; failed: number; tokensIn: number; tokensOut: number; weight: number; models: Record<string, number> }
type Days = Record<string, Record<string, Tallied>>;
const KEEP = 35, file = () => path.join(path.dirname(process.env.DATA_FILE || path.join(process.cwd(), "data", "store.json")), "ai-usage.json");
const read = (): Days => { try { const x = JSON.parse(fs.readFileSync(file(), "utf8")); return x && typeof x === "object" && !Array.isArray(x) ? x : {}; } catch { return {}; } };
const dayOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function tally(c: AiCall, now = new Date()) {
  const all = read(), day = (all[dayOf(now)] ??= {}), x = (day[jobOf(c.task).what] ??= { calls: 0, failed: 0, tokensIn: 0, tokensOut: 0, weight: 0, models: {} });
  x.calls++; if (!c.ok) x.failed++; x.tokensIn += c.tokensIn; x.tokensOut += c.tokensOut; x.weight = +(x.weight + (c.planUsd ?? c.costUsd)).toFixed(6); x.models[c.model] = (x.models[c.model] ?? 0) + 1;
  for (const d of Object.keys(all).sort().slice(0, -KEEP)) delete all[d];
  try { fs.mkdirSync(path.dirname(file()), { recursive: true }); const tmp = `${file()}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(all)); fs.renameSync(tmp, file()); } catch { /* read-only disk: not counted */ }
}
export interface UsageRow { work: string; calls: number; failed: number; tokens: number; share: number; models: string[] }
/** The last days together, the biggest user first. */
export function usageByWork(days = 7, now = new Date()): { rows: UsageRow[]; calls: number; tokens: number; days: number } {
  const all = read(), since = dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - days + 1)), sum = new Map<string, Tallied>(), seen = Object.keys(all).filter((d) => d >= since && d <= dayOf(now));
  for (const d of seen) for (const [work, x] of Object.entries(all[d])) {
    const a = sum.get(work) ?? { calls: 0, failed: 0, tokensIn: 0, tokensOut: 0, weight: 0, models: {} }; a.calls += x.calls; a.failed += x.failed; a.tokensIn += x.tokensIn; a.tokensOut += x.tokensOut; a.weight += x.weight;
    for (const [m, n] of Object.entries(x.models)) a.models[m] = (a.models[m] ?? 0) + n; sum.set(work, a);
  }
  const xs = [...sum], weight = xs.reduce((n, [, x]) => n + x.weight, 0), tokens = xs.reduce((n, [, x]) => n + x.tokensIn + x.tokensOut, 0);   // a free local model has no weight: tokens count then
  const rows = xs.map(([work, x]) => ({ work, calls: x.calls, failed: x.failed, tokens: x.tokensIn + x.tokensOut, share: weight ? x.weight / weight : tokens ? (x.tokensIn + x.tokensOut) / tokens : 0, models: Object.entries(x.models).sort((a, b) => b[1] - a[1]).map(([m]) => m) }));
  return { rows: rows.sort((a, b) => b.share - a.share || b.calls - a.calls), calls: xs.reduce((n, [, x]) => n + x.calls, 0), tokens, days: seen.length };
}
