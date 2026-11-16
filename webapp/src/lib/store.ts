import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type { Store, Proposal, AuditEntry } from "./types";
import { seedStore, STORE_VERSION } from "./seed";
import { tierOf, PolicyViolation } from "./tiers";

// File-backed JSON store: simple, deployable on any host with a persistent volume (Docker, VPS, Railway, Fly).
// For serverless (Vercel) swap load()/save() for a Postgres/KV client; the agents themselves are pure functions.
const FILE = process.env.DATA_FILE || path.join(process.cwd(), "data", "store.json");
let cache: Store | null = null;

export function load(): Store {
  if (cache) return cache;
  try {
    cache = JSON.parse(fs.readFileSync(FILE, "utf8")) as Store;
    if (cache.version !== STORE_VERSION) throw new Error("old data format");
  } catch {
    cache = seedStore();
    save(cache, { force: true });
  }
  return cache!;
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
    cache = s;
  } catch (e) {
    if (e instanceof ConflictError) throw e;
    cache = s;                                               /* read-only filesystem: keep in memory only */
  }
}

/** A fresh copy read from disk that leaves the in-memory copy alone, for readers that only watch (the Office live feed). Falls back to the in-memory copy when there is no file. */
export function peek(): Store { try { return JSON.parse(fs.readFileSync(FILE, "utf8")) as Store; } catch { return load(); } }
/** Cheap "did the data change?" check: changes whenever the file is rewritten. */
export function fileStamp(): string { try { const st = fs.statSync(FILE); return `${st.mtimeMs}:${st.size}`; } catch { return `mem:${cache?.rev ?? 0}`; } }

/** Re-read from disk (drops the in-memory copy). */
export function refresh(): Store { cache = null; return load(); }

/** Read-modify-write on the freshest data, retried on conflict. Use for changes that must not be lost when several instances run. */
export function transact<T>(fn: (s: Store) => T, retries = 3): T {
  for (let i = 0; ; i++) {
    const s = refresh();
    const r = fn(s);
    try { save(s); return r; } catch (e) { if (!(e instanceof ConflictError) || i >= retries) throw e; }
  }
}

export function reset(): Store {
  const s = seedStore();
  save(s, { force: true });
  cache = s;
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
