/** Live feed for the Office, pure: what the page may see of the store (amounts masked, no proposal titles), a cursor that says how far a client has read,
 *  the difference since a cursor, and how a client merges that difference. A reconnect with an old cursor neither repeats nor loses anything.
 *  Read-only: nothing here changes the store. */
import type { Store, Proposal, AgentEvent, AuditEntry } from "../types";
import { maskAmounts, type AuditRec, type PropRec, type Records } from "./timeline";
import type { OfficeEvent } from "./sim";

export const LIMITS = { events: 200, audit: 300, proposals: 200 };
export interface OfficeView extends Records { today: string; rev: number; eventsTotal: number; auditTotal: number; cursor: string }

// What leaves the server: no proposal title, summary or detail (they can contain prices); notices and audit details with amounts masked.
const prop = (p: Proposal): PropRec => ({ id: p.id, agent: p.agent, type: p.action.type, status: p.status, createdAt: p.createdAt, decidedAt: p.decidedAt });
const event = (e: AgentEvent): OfficeEvent => { const d = (e.data ?? {}) as Record<string, unknown>; return { id: e.id, t: e.t, type: e.type, source: e.source, handledBy: e.handledBy, notices: e.notices.map((n) => maskAmounts(n).slice(0, 140)), data: { proposalId: d.proposalId, decision: d.decision, actionType: d.actionType, routine: d.routine, demo: d.demo } }; };
// Audit lines about proposals carry the proposal title after the id; only the id is sent.
const entry = (a: AuditEntry): AuditRec => ({ t: a.t, actor: a.actor, event: a.event, detail: a.event.startsWith("proposal.") ? a.detail.split(":")[0].slice(0, 40) : maskAmounts(a.detail).slice(0, 160) });

/** How far a client has read: last event id, number of proposals, number of audit entries. Decisions are found through the audit log, which only ever grows. */
export interface Cursor { e: string; p: number; a: number }
export const encodeCursor = (c: Cursor) => `${c.e}|${c.p}|${c.a}`;
export function parseCursor(s: string | null | undefined): Cursor | null {
  if (!s) return null; const m = /^([^|]*)\|(\d+)\|(\d+)$/.exec(s.trim()); return m ? { e: m[1], p: +m[2], a: +m[3] } : null;
}
export function cursorOf(s: Store): Cursor { const ev = s.events ?? []; return { e: ev.length ? ev[ev.length - 1].id : "", p: s.proposals.length, a: s.audit.length }; }

export function officeView(s: Store): OfficeView {
  return { today: s.today, rev: s.rev ?? 0, eventsTotal: (s.events ?? []).length, auditTotal: s.audit.length, cursor: encodeCursor(cursorOf(s)),
    proposals: s.proposals.slice(0, LIMITS.proposals).map(prop), events: (s.events ?? []).slice(-LIMITS.events).map(event), audit: s.audit.slice(-LIMITS.audit).map(entry) };
}

export interface Delta { reset: boolean; empty: boolean; cursor: string; today: string; rev: number; eventsTotal: number; auditTotal: number; auditFrom: number; events: OfficeEvent[]; proposals: PropRec[]; audit: AuditRec[] }
/** Everything recorded since the cursor, oldest first. No cursor, or a cursor from before a data reset, gives the whole (limited) view with reset = true. */
export function diffSince(s: Store, c: Cursor | null): Delta {
  const ev = s.events ?? [], now = cursorOf(s), base = { cursor: encodeCursor(now), today: s.today, rev: s.rev ?? 0, eventsTotal: ev.length, auditTotal: s.audit.length };
  const at = c && c.e ? ev.findIndex((x) => x.id === c.e) : -1;
  if (!c || c.p > s.proposals.length || c.a > s.audit.length || (c.e !== "" && at < 0 && ev.length < 500)) {     // unknown event id while the log is not full: the data was reset
    const v = officeView(s); return { ...base, reset: true, empty: false, auditFrom: Math.max(0, s.audit.length - v.audit.length), events: v.events, proposals: [...v.proposals].reverse(), audit: v.audit };
  }
  const events = (c.e === "" ? ev : at < 0 ? ev.slice(-LIMITS.events) : ev.slice(at + 1)).map(event);           // id rolled out of a full log: send the window, the client drops what it has
  const fresh = s.proposals.slice(0, s.proposals.length - c.p).reverse();
  const decidedIds = new Set(s.audit.slice(c.a).filter((x) => x.event === "proposal.approved" || x.event === "proposal.rejected").map((x) => x.detail.split(":")[0]));
  const changed = s.proposals.filter((p) => decidedIds.has(p.id));                                              // decided since the cursor
  const ids = new Set(fresh.map((p) => p.id)), proposals = [...fresh, ...changed.filter((p) => !ids.has(p.id))].map(prop);
  const from = Math.max(c.a, s.audit.length - LIMITS.audit), audit = s.audit.slice(from).map(entry);
  return { ...base, reset: false, empty: !events.length && !proposals.length && !audit.length, auditFrom: from, events, proposals, audit };
}

/** Client side: fold a delta into the view. Applying the same delta twice, or one that overlaps what is already there, changes nothing. */
export function mergeDelta(v: OfficeView, d: Delta): OfficeView {
  const head = { today: d.today, rev: Math.max(d.rev, d.reset ? 0 : v.rev), eventsTotal: d.eventsTotal, auditTotal: d.auditTotal, cursor: d.cursor };
  if (d.reset) return { ...head, events: d.events.slice(-LIMITS.events), proposals: [...d.proposals].reverse().slice(0, LIMITS.proposals), audit: d.audit.slice(-LIMITS.audit) };
  const have = new Set(v.events.map((e) => e.id)), events = [...v.events, ...d.events.filter((e) => !have.has(e.id))].slice(-LIMITS.events);
  const byId = new Map(d.proposals.map((p) => [p.id, p])), known = new Set(v.proposals.map((p) => p.id));
  const proposals = [...d.proposals.filter((p) => !known.has(p.id)).reverse(), ...v.proposals.map((p) => byId.get(p.id) ?? p)].slice(0, LIMITS.proposals);       // newest first, like the store
  const skip = Math.max(0, v.auditTotal - d.auditFrom), audit = [...v.audit, ...d.audit.slice(skip)].slice(-LIMITS.audit);
  return { ...head, auditTotal: Math.max(v.auditTotal, d.auditTotal), events, proposals, audit };
}
