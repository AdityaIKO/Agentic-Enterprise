/** Recorded data to scenes over time, pure: proposals, the event log and the audit log become "beats" (one scene each),
 *  a day is picked and squeezed into a short replay, and the details panel for one agent is put together.
 *  Everything here only READS records. Nothing approves, sends or changes anything. */
import { AGENTS, OWNER, agentById, agentForActor, actionLabel, actionTiers, agentTier, type ActionTier } from "./layout";
import { directivesForEvent, clip, type Directive, type OfficeEvent } from "./sim";
import type { Tier } from "../tiers";

export interface AuditRec { t: string; actor: string; event: string; detail: string }
export interface PropRec { id: string; agent: string; type: string; status: "pending" | "approved" | "rejected"; createdAt: string; decidedAt?: string }
export interface Records { events: OfficeEvent[]; audit: AuditRec[]; proposals: PropRec[] }
export interface Beat { key: string; t: number; kind: "proposal" | "event" | "audit"; label: string; source: string; directives: Directive[] }

/** Amounts never reach the Office page: any money figure in a log line is replaced. */
export const maskAmounts = (text: string) => text.replace(/\b(USD|IDR|EUR|Rp)\.?\s?\d(?:[\d.,]*\d)?/gi, "$1 ···").replace(/[$€]\s?\d(?:[\d.,]*\d)?/g, "$ ···");
const words = (t: string) => t.replace(/[._]/g, " ");
const ms = (iso: string) => { const n = Date.parse(iso); return isNaN(n) ? 0 : n; };
const ORDER = { proposal: 0, event: 1, audit: 2 };

/** One beat per proposal (its agent carries the document to the owner), per recorded event, and, when asked, per audit entry by an agent. Oldest first. */
export function buildBeats(rec: Records, o: { audit?: boolean } = {}): Beat[] {
  const out: Beat[] = [];
  for (const p of rec.proposals) {
    const a = agentForActor(p.agent), what = actionLabel(p.type);
    out.push({ key: `p:${p.id}`, t: ms(p.createdAt), kind: "proposal", label: `${what} proposed by ${a?.name ?? p.agent}`, source: p.agent,
      directives: [a ? { kind: "deliver", actor: a.id, text: `${what} drafted. Taking it to the owner.`, proposalId: p.id } : { kind: "tray", proposalId: p.id }] });
  }
  for (const e of rec.events) out.push({ key: `e:${e.id}`, t: ms(e.t), kind: "event", label: e.type === "routine.completed" ? `${String(e.data.routine ?? "daily")} routine${e.data.demo ? " (demo run)" : ""}` : e.type, source: e.source, directives: directivesForEvent(e, rec.proposals) });
  if (o.audit) rec.audit.forEach((a, i) => {
    const who = agentForActor(a.actor); if (!who || a.event.startsWith("proposal.")) return;          // proposals and decisions already have their own beats
    out.push({ key: `a:${i}:${a.t}`, t: ms(a.t), kind: "audit", label: a.event, source: a.actor, directives: [{ kind: "say", actor: who.id, text: words(a.event) }] });
  });
  return out.sort((x, y) => x.t - y.t || ORDER[x.kind] - ORDER[y.kind]);
}

/** The latest local calendar day that has any beat, as the span from its first to its last beat (padded, at least ten minutes).
 *  tzOffsetMin is what Date.getTimezoneOffset() returns (UTC minus local, in minutes). */
export function dayWindow(beats: Beat[], tzOffsetMin: number): { from: number; to: number; beats: Beat[] } | null {
  if (!beats.length) return null;
  const DAY = 86400000, off = tzOffsetMin * 60000, last = beats[beats.length - 1].t, start = Math.floor((last - off) / DAY) * DAY + off;
  const day = beats.filter((b) => b.t >= start && b.t < start + DAY), a = day[0].t, b = day[day.length - 1].t, pad = Math.max((b - a) * 0.05, 120000);
  let from = a - pad, to = b + pad; if (to - from < 600000) { const m = (a + b) / 2; from = m - 300000; to = m + 300000; }
  return { from, to, beats: day };
}

/** Squeeze the beats of a window into `duration` seconds: in order, roughly proportional to their recorded time, never closer than `gap`, finished before the end.
 *  Above `max` beats, audit beats are thinned first (events and proposals are always kept). */
export function scheduleReplay(beats: Beat[], from: number, to: number, duration = 30, gap = 0.45, max = 48): { at: number; beat: Beat }[] {
  let list = beats;
  if (list.length > max) { const core = list.filter((b) => b.kind !== "audit").length, room = Math.max(0, max - core), aud = list.filter((b) => b.kind === "audit"), keep = new Set(aud.filter((_, i) => room > 0 && Math.floor((i * room) / aud.length) !== Math.floor(((i - 1) * room) / aud.length)).map((b) => b.key)); list = list.filter((b) => b.kind !== "audit" || keep.has(b.key)); }
  const span = Math.max(1, to - from), end = duration - 2; let prev = -Infinity;
  const out = list.map((beat) => { const at = Math.max(0.5 + Math.min(1, Math.max(0, (beat.t - from) / span)) * (end - 0.5), prev + gap); prev = at; return { at, beat }; });
  const lastAt = out.length ? out[out.length - 1].at : 0;
  return lastAt > end ? out.map((x) => ({ ...x, at: (x.at * end) / lastAt })) : out;
}

/** Documents already waiting on the tray when a replay window opens: created before it and not decided before it. */
export const trayAt = (proposals: PropRec[], at: number) => proposals.filter((p) => ms(p.createdAt) < at && (p.status === "pending" || ms(p.decidedAt ?? "") >= at)).map((p) => p.id);

export interface PanelLine { t: string; text: string }
export interface AgentPanel { id: string; name: string; division: string; role: string; tier: Tier | "human"; actions: ActionTier[]; counts: { pending: number; approved: number; rejected: number }; last: PanelLine[] }
/** What the details panel shows for one agent (or the owner): tier, actions with their tiers, proposal counts and its latest recorded actions, newest first. */
export function agentPanel(id: string, rec: Records, n = 6): AgentPanel | null {
  const isOwner = id === OWNER.id, a = agentById(id); if (!a && !isOwner) return null;
  const mine = (actor: string) => (isOwner ? actor.trim().toLowerCase() === "owner" : agentForActor(actor)?.id === id);
  const props = isOwner ? rec.proposals : rec.proposals.filter((p) => mine(p.agent));
  const lines: (PanelLine & { n: number })[] = [
    ...rec.audit.filter((x) => mine(x.actor)).map((x) => ({ t: x.t, n: ms(x.t), text: clip(maskAmounts(`${words(x.event)}: ${x.detail}`), 110) })),
    ...rec.events.filter((e) => mine(e.source)).map((e) => ({ t: e.t, n: ms(e.t), text: `event ${e.type}` })),
    ...rec.events.filter((e) => e.handledBy.some(mine)).map((e) => ({ t: e.t, n: ms(e.t), text: `reacted to ${e.type}${e.notices[0] ? `: ${clip(maskAmounts(e.notices[0]), 70)}` : ""}` })),
  ];
  return {
    id, name: isOwner ? OWNER.name : a!.name, division: isOwner ? "Owner's room" : a!.division, role: isOwner ? "The human in the loop. Approves or rejects every proposal on Today. This page cannot." : a!.role,
    tier: isOwner ? "human" : agentTier(a!), actions: isOwner ? [] : actionTiers(a!),
    counts: { pending: props.filter((p) => p.status === "pending").length, approved: props.filter((p) => p.status === "approved").length, rejected: props.filter((p) => p.status === "rejected").length },
    last: lines.sort((x, y) => y.n - x.n).slice(0, n).map(({ t, text }) => ({ t, text })),
  };
}
export const PANEL_IDS = [...AGENTS.map((a) => a.id), OWNER.id];
