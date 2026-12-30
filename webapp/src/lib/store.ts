import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type { Store, Proposal, AuditEntry } from "./types";
import { seedStore, STORE_VERSION, BBQ_COCONUT } from "./seed";
import { cleanedLine, cleanStore, removeExamples } from "./demo";
import { tidyNames } from "./sales/letter";
import { rightStands } from "./sales/stand";
import { tierOf, PolicyViolation } from "./tiers";

// File-backed JSON store: simple, deployable on any host with a persistent volume (Docker, VPS, Railway, Fly).
// For serverless (Vercel) swap load()/save() for a Postgres/KV client; the agents themselves are pure functions.
const FILE = process.env.DATA_FILE || path.join(process.cwd(), "data", "store.json");
let cache: Store | null = null, cacheStamp = "";
/** Where the data lives (for backups and the reliability checks). */
export const dataFile = () => FILE;
// Next.js can load this module more than once in one server (pages, API routes and the start-up code for the scheduler and the Telegram bot).
// Each copy has its own cache, so load() re-reads the file when another copy (or process) has rewritten it since this copy last read or wrote it.
const stamp = () => { try { const st = fs.statSync(FILE); return `${st.mtimeMs}:${st.size}`; } catch { return ""; } };

/** The business date: the server's local calendar day (Jakarta unless APP_TZ says otherwise). It is set on every load, so follow-ups, overdue
 *  invoices and stale freight move with the calendar. APP_TODAY pins it for demos and tests. */
export const localDay = (d: Date | string) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
export const businessDate = () => process.env.APP_TODAY || localDay(new Date());
const dated = (s: Store): Store => { s.today = businessDate(); return s; };

/** What a new installation starts with: products, suppliers and settings, but no made-up orders. DEMO_DATA=1 (tests, trying things out) adds the examples. */
const firstStore = (examples = process.env.DEMO_DATA === "1"): Store => (examples ? { ...seedStore(), examples: "kept" } : cleanStore());
/** Once, on data from before the examples could be taken out: a copy is kept, then the shipped example orders, leads and channel numbers go. */
function withoutExamples(s: Store): void {
  if (s.examples) return; if (process.env.DEMO_DATA === "1") { s.examples = "kept"; return; }
  const dir = path.join(path.dirname(FILE), "backups"), name = `before-examples-went-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.json`;
  try { fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(FILE, path.join(dir, name)); } catch { return; }     // no copy, no change: tried again at the next start
  const what = cleanedLine(removeExamples(s)); tidyNames(s); if (what) audit(s, "system", "examples.removed", `${what}. The data as it was: backups/${name}`);
  save(s);
}

/** Once after the update: companies that were called "contacted" although their letter had not gone out are put right (sales/stand.ts). */
function standsOnce(s: Store): void { if (s.sales?.stands || !s.leads?.some((l) => l.outreach?.length)) return; const n = rightStands(s); (s.sales ??= {}).stands = 1; audit(s, "system", "leads.stands", `${n} approved letters wait for the owner to send them`); save(s); }

const usable = (x: unknown): x is Store => { const s = x as Store; return !!s && s.version === STORE_VERSION && Array.isArray(s.products) && Array.isArray(s.orders) && !!s.settings; };
/** The data file is there but cannot be used (damaged, or an old format). It is never thrown away: it is set aside, and the newest daily backup that
 *  works takes its place. Only when there is none does the app start empty. */
function recover(why: string): Store {
  const aside = path.join(path.dirname(FILE), `store.unreadable-${new Date().toISOString().replace(/[:.]/g, "-")}.json`); fs.copyFileSync(FILE, aside);
  const dir = path.join(path.dirname(FILE), "backups"); let from = "";
  let s: Store | null = null; for (const f of (() => { try { return fs.readdirSync(dir).filter((x) => x.endsWith(".json")).sort().reverse(); } catch { return []; } })()) { try { const x = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")); if (usable(x)) { s = x; from = f; break; } } catch { /* the next one */ } }
  s ??= firstStore(); audit(s, "system", "store.recovered", `the data file could not be used (${why}); it was kept as ${path.basename(aside)}. ${from ? `Restored from the backup ${from}.` : "No usable backup: started empty."}`);
  save(s, { force: true }); return s;
}
export function load(): Store {
  if (cache && (cacheStamp === "" || stamp() === cacheStamp)) return dated(cache);
  let text: string; const st = stamp();
  try { text = fs.readFileSync(FILE, "utf8"); }
  catch (e) { if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e; cache = firstStore(); save(cache, { force: true }); return dated(cache); }   // no file yet: a new installation. Any other read problem is an error, never a reason to start over
  let s: unknown, why = ""; try { s = JSON.parse(text); } catch (e) { why = (e as Error).message.slice(0, 100); }
  if (!usable(s)) return dated((cache = recover(why || `format ${(s as Store)?.version ?? "unknown"}, expected ${STORE_VERSION}`)));
  cache = s; cacheStamp = st;
  if (!cache.products.some((x) => x.category === "bbq-coconut")) cache.products.push({ ...BBQ_COCONUT });   // older data files: add the BBQ coconut product
  try { withoutExamples(cache); standsOnce(cache); } catch (e) { if (!(e instanceof ConflictError)) throw e; cache = null; cacheStamp = ""; return load(); }   // another process has just done it
  return dated(cache);
}

/** Optimistic locking: every save carries the revision it was loaded at. If another process wrote the file in between, the save is refused
 *  instead of silently overwriting that write ("lost update"). Single instance: never triggers. Several instances on one volume: the second writer gets a ConflictError. */
export class ConflictError extends Error { constructor() { super("The data changed in another session. Reload and try again."); } }
const fileRev = (): number => { try { return (JSON.parse(fs.readFileSync(FILE, "utf8")) as Store).rev ?? 0; } catch { return 0; } };

export function save(s: Store, opts: { force?: boolean } = {}) {
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    if (!opts.force && fs.existsSync(FILE) && fileRev() !== (s.rev ?? 0)) throw new ConflictError();
    s.rev = (s.rev ?? 0) + 1;
    const tmp = `${FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(s, null, 1));
    fs.renameSync(tmp, FILE);                                // atomic replace: a crash never leaves a half-written file
    cache = s; cacheStamp = stamp();
  } catch (e) {
    if (e instanceof ConflictError) throw e;
    cache = s;                                               /* read-only filesystem: keep in memory only */
  }
}

/** A fresh copy read from disk that leaves the in-memory copy alone, for readers that only watch (the Office live feed). Falls back to the in-memory copy when there is no file. */
export function peek(): Store { try { return dated(JSON.parse(fs.readFileSync(FILE, "utf8")) as Store); } catch { return load(); } }
/** Cheap "did the data change?" check: changes whenever the file is rewritten. */
export function fileStamp(): string { try { const st = fs.statSync(FILE); return `${st.mtimeMs}:${st.size}`; } catch { return `mem:${cache?.rev ?? 0}`; } }

/** Re-read from disk (drops the in-memory copy). */
export function refresh(): Store { cache = null; cacheStamp = ""; return load(); }

/** Read-modify-write on the freshest data, retried on conflict. Use for changes that must not be lost when several instances run. */
export function transact<T>(fn: (s: Store) => T, retries = 3): T {
  for (let i = 0; ; i++) {
    const s = refresh();
    const r = fn(s);
    try { save(s); return r; } catch (e) { if (!(e instanceof ConflictError) || i >= retries) throw e; }
  }
}

/** transact for work that waits on something (a model call, a parser). The work re-runs on the fresh data if another writer saved in between. */
export async function transactAsync<T>(fn: (s: Store) => Promise<T>, retries = 3): Promise<T> {
  for (let i = 0; ; i++) {
    const s = refresh();
    const r = await fn(s);
    try { save(s); return r; } catch (e) { if (!(e instanceof ConflictError) || i >= retries) throw e; }
  }
}

/** Like transact, but writes only when fn reports a change (for passes that run every few seconds and usually change nothing). */
export function update<T>(fn: (s: Store) => { result: T; changed: boolean }, retries = 3): T {
  for (let i = 0; ; i++) {
    const s = refresh(); const r = fn(s); if (!r.changed) return r.result;
    try { save(s); return r.result; } catch (e) { if (!(e instanceof ConflictError) || i >= retries) throw e; }
  }
}

/** Starts over. examples: with the made-up orders and leads, to try things out. */
export function reset(examples?: boolean): Store {
  const s = firstStore(examples);
  save(s, { force: true });
  cache = s; cacheStamp = stamp();
  return s;
}

export function uid(prefix: string) {
  return `${prefix}-${crypto.randomBytes(3).toString("hex")}`;
}

/** Hash-chained audit log: every agent action and human decision is recorded and tamper-evident. */
export function audit(s: Store, actor: string, event: string, detail: string) {
  const prev = s.audit.length ? s.audit[s.audit.length - 1].hash : "0".repeat(64);
  const e: Omit<AuditEntry, "hash"> = { t: new Date().toISOString(), actor, event, detail, prev };
  const hash = crypto.createHash("sha256").update(JSON.stringify(e)).digest("hex");
  s.audit.push({ ...e, hash });
}

export function auditIntact(s: Store): boolean {
  let prev = "0".repeat(64);
  for (const a of s.audit) {
    const { hash, ...rest } = a;
    if (rest.prev !== prev) return false;
    if (crypto.createHash("sha256").update(JSON.stringify(rest)).digest("hex") !== hash) return false;
    prev = hash;
  }
  return true;
}

/** Agents never change business data directly: they file a proposal that a human approves (level 2). */
export function propose(s: Store, p: Omit<Proposal, "id" | "status" | "createdAt">): Proposal {
  const tier = tierOf(p.action.type);
  if (tier === "hard_block") { audit(s, p.agent, "policy.violation", `${p.action.type} blocked`); throw new PolicyViolation(p.action.type, tier); }
  if (tier === "auto") throw new PolicyViolation(p.action.type, tier);      // read/draft/summarise are not commitments and never need approval
  const prop: Proposal = { ...p, id: uid("PR"), status: "pending", createdAt: new Date().toISOString() };
  s.proposals.unshift(prop);
  audit(s, p.agent, "proposal.created", `${prop.id}: ${p.title}`);
  return prop;
}
