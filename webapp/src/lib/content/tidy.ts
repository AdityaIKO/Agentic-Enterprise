/** Keeps the disk free: two posts a day leave a few hundred MB of drafts and copies. Only files KCMAS made itself, in renders/CD-<date> and packages/<date>;
 *  the library with the owner's own photos and clips is never touched. */
import fs from "node:fs";
import path from "node:path";
import type { Store } from "../types";
import { dirs, mediaPath } from "./media";

export const KEEP = { drafts: 3, packages: 30, finals: 90 };                            // days
const age = (name: string, today: string) => { const d = name.match(/\d{4}-\d{2}-\d{2}/)?.[0]; return d ? Math.round((Date.parse(today) - Date.parse(d)) / 86400000) : -1; };
const list = (d: string) => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch { return []; } };
function walk(d: string, each: (f: string) => void) { for (const e of list(d)) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f, each); else if (e.isFile()) each(f); } }
/** Removes the cuts nobody chose after 3 days, the ready-to-post copies after 30 and the finished files after 90. Returns the bytes freed. */
export function tidy(s: Pick<Store, "contentDays">, today: string): number {
  let freed = 0; const drop = (f: string) => { try { const n = fs.statSync(f).size; fs.unlinkSync(f); freed += n; } catch { /* in use or gone */ } }, bare = (d: string) => { for (const e of list(d)) if (e.isDirectory()) bare(path.join(d, e.name)); try { if (!list(d).length) fs.rmdirSync(d); } catch { /* not empty */ } };
  for (const e of list(dirs.renders)) {
    if (!e.isDirectory() || !/^CD-\d{4}-\d{2}-\d{2}(-\d)?$/.test(e.name)) continue; const old = age(e.name, today), d = (s.contentDays ?? []).find((x) => x.id === e.name); if (old <= KEEP.drafts || (d && ["brief", "editing", "changes", "awaiting-owner", "approved"].includes(d.status) && old <= KEEP.packages)) continue;
    const keep = new Set(old > KEEP.finals ? [] : (d?.versions.find((v) => v.id === d.chosen)?.renders ?? []).flatMap((r) => [r.file, r.thumb, r.polished?.original]).filter((x): x is string => !!x).map((x) => mediaPath(x))), dir = path.join(dirs.renders, e.name);
    walk(dir, (f) => { if (!keep.has(f)) drop(f); }); bare(dir);
  }
  for (const e of list(dirs.packages)) if (e.isDirectory() && /^\d{4}-\d{2}-\d{2}(-\d)?$/.test(e.name) && age(e.name, today) > KEEP.packages) { const dir = path.join(dirs.packages, e.name); walk(dir, drop); bare(dir); }
  return freed;
}
