/** Answers that stay true: the same text checked by the same rules gets the same verdict, today and next month. Kept in a file next to the data, so a restart
 *  does not pay for them again. Only for work whose question holds everything the answer depends on. */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

interface Kept { at: number; value: unknown }
const KEEP = 1500, file = () => path.join(path.dirname(process.env.DATA_FILE || path.join(process.cwd(), "data", "store.json")), "ai-memory.json");
const read = (): Record<string, Kept> => { try { const x = JSON.parse(fs.readFileSync(file(), "utf8")); return x && typeof x === "object" && !Array.isArray(x) ? x : {}; } catch { return {}; } };
export const memoryKey = (...x: string[]) => crypto.createHash("sha256").update(x.join("\u0000")).digest("hex").slice(0, 32);
export function recall<T>(key: string, days = 180, now = Date.now()): T | undefined { const k = read()[key]; return k && now - k.at < days * 86400000 ? (k.value as T) : undefined; }
export function remember(key: string, value: unknown, now = Date.now()) {
  const all = read(); all[key] = { at: now, value }; const keys = Object.keys(all); if (keys.length > KEEP) for (const k of keys.sort((a, b) => all[a].at - all[b].at).slice(0, keys.length - KEEP)) delete all[k];
  try { fs.mkdirSync(path.dirname(file()), { recursive: true }); const tmp = `${file()}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(all)); fs.renameSync(tmp, file()); } catch { /* read-only disk: asked again next time */ }
}
