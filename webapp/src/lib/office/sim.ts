/** Movement logic for the office, pure and deterministic (seeded), separate from the three.js drawing.
 *  It turns RECORDED events into small scenes (who walks where, who turns to whom, what the bubble says) and fills quiet time with a seeded wander.
 *  This is an animation of recorded data. No agent runs here and nothing is approved, sent or changed. */
import { AGENTS, OWNER, OWNER_SEAT, OWNER_VISIT, OWNER_SPOTS, MEETING_SPOTS, MEETING_TABLE, COFFEE_SPOTS, COFFEE_BAR, COFFEE_STOOLS, LOUNGE_SPOTS, LOUNGE_TABLE, seatOf, visitSpot, agentForActor, actionLabel, type Pt, type Rect } from "./layout";
import { findPath, walkable } from "./path";

export const SPEED = 2.4;                         // metres per second
export type Activity = "desk" | "coffee" | "meeting" | "visiting" | "lounge" | "delivering" | "talking";

/** mulberry32: small seeded random generator, so the same seed always gives the same office. */
export function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
/** Seeded starting direction per person, so they do not all face the same way. One of 16 compass steps. */
export function initialFacing(id: string, seed: number) { return (Math.floor(rng(hash(id) ^ seed)() * 16) / 16) * Math.PI * 2 - Math.PI; }
export const angleTo = (from: Pt, to: Pt) => Math.atan2(to.x - from.x, to.z - from.z);
const mid = (r: Rect): Pt => ({ x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 });

export interface Step { to: Pt; face?: Pt; angle?: number; hold: number; say?: string; carry?: boolean; deliver?: string[]; activity: Activity;
  /** direct: walk straight to `to` without path-finding (the short hop onto a bar stool and back). sit: sit down there. */
  direct?: boolean; sit?: boolean }
export interface Actor { id: string; x: number; z: number; facing: number; plan: Step[]; path: Pt[]; hold: number; moving: boolean; carrying: boolean; busy: boolean; activity: Activity; sidestep: boolean; seated: boolean; direct: boolean }
export interface Bubble { id: number; actor: string; text: string; until: number }
export interface Sim { t: number; seed: number; rand: () => number; actors: Record<string, Actor>; bubbles: Bubble[]; nextBubble: number;
  /** Proposal ids lying on the owner's tray: put there when a document is handed over, removed when the recorded decision is shown. */
  tray: string[];
  /** False during the day replay: idle agents then stay at their desks. */
  wander: boolean }

export function createSim(seed = 7): Sim {
  const rand = rng(seed), actors: Record<string, Actor> = {};
  for (const id of [...AGENTS.map((a) => a.id), OWNER.id]) { const s = seatOf(id); actors[id] = { id, x: s.x, z: s.z, facing: initialFacing(id, seed), plan: [], path: [], hold: 1 + rand() * 6, moving: false, carrying: false, busy: false, activity: "desk", sidestep: false, seated: false, direct: false }; }
  return { t: 0, seed, rand, actors, bubbles: [], nextBubble: 1, tray: [], wander: true };
}

export function say(sim: Sim, actor: string, text: string, seconds = 4) { sim.bubbles = sim.bubbles.filter((b) => b.actor !== actor); sim.bubbles.push({ id: sim.nextBubble++, actor, text: clip(text), until: sim.t + seconds }); }
export const clip = (t: string, n = 110) => (t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t);

const deskStep = (id: string, hold: number): Step => { const s = seatOf(id); return { to: { x: s.x, z: s.z }, angle: s.angle, hold, activity: "desk" }; };
const pick = <T,>(sim: Sim, a: T[]): T => a[Math.floor(sim.rand() * a.length)];

const close = (a: Pt, b: Pt, d: number) => Math.hypot(a.x - b.x, a.z - b.z) < d;
/** True when someone else stands on a spot or is on the way to it, so two people never share one. */
export function taken(sim: Sim, p: Pt, self: string) { return Object.values(sim.actors).some((b) => b.id !== self && ((!b.moving && close(b, p, 0.7)) || b.plan.some((s) => close(s.to, p, 0.7)))); }
const freeSpot = (sim: Sim, spots: Pt[], self: string): Pt | null => { const f = spots.filter((p) => !taken(sim, p, self)); return f.length ? pick(sim, f) : null; };

/** What an idle agent does next: mostly its own desk, sometimes coffee, the meeting table, a colleague or the lounge, then back to the desk. A full place means: stay at the desk. */
export function wanderPlan(sim: Sim, id: string): Step[] {
  const r = sim.rand(), back = deskStep(id, 7 + sim.rand() * 10), out = (to: Pt | null, face: Pt, hold: number, activity: Activity): Step[] => (to ? [{ to, face, hold, activity }, back] : [back]);
  if (r < 0.52) return [back];
  if (r < 0.64) {                                                             // coffee: sit on a free stool, or stand at the end of the bar
    const stools = COFFEE_STOOLS.filter((s) => !taken(sim, s.seat, id) && !taken(sim, s.approach, id)), stand = COFFEE_SPOTS.filter((p) => !taken(sim, p, id)), n = stools.length + stand.length;
    if (!n) return [back]; const k = Math.floor(sim.rand() * n);
    if (k >= stools.length) return [{ to: stand[k - stools.length], face: mid(COFFEE_BAR), hold: 4 + sim.rand() * 5, activity: "coffee" }, back];
    const s = stools[k];
    return [{ to: s.approach, face: s.seat, hold: 0.05, activity: "coffee" }, { to: s.seat, direct: true, sit: true, angle: Math.PI, hold: 5 + sim.rand() * 6, activity: "coffee" }, { to: s.approach, direct: true, hold: 0.05, activity: "coffee" }, back];
  }
  if (r < 0.77) return out(freeSpot(sim, MEETING_SPOTS, id), mid(MEETING_TABLE), 4 + sim.rand() * 5, "meeting");
  if (r < 0.9) { const other = pick(sim, AGENTS.filter((a) => a.id !== id)); return out(taken(sim, visitSpot(other.id), id) ? null : visitSpot(other.id), seatOf(other.id), 3 + sim.rand() * 4, "visiting"); }
  return out(freeSpot(sim, LOUNGE_SPOTS, id), mid(LOUNGE_TABLE), 4 + sim.rand() * 5, "lounge");
}

/** People do not walk through each other: a walker steps to the side of anyone close in front of it, then finds its way again. */
function avoidOthers(sim: Sim, a: Actor) {
  const goal = a.path[a.path.length - 1]; a.sidestep = false; if (!goal || a.direct || close(a, goal, 0.9)) return;
  const hx = Math.sin(a.facing), hz = Math.cos(a.facing), R = 0.85;
  for (const b of Object.values(sim.actors)) {
    if (b.id === a.id) continue; const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz); if (d >= R || dx * hx + dz * hz < 0) continue;
    const rx = hz, rz = -hx, side = dx * rx + dz * rz > 0.02 ? -1 : 1, push = Math.min(0.12, (R - d) * 0.6), nx = a.x + rx * side * push, nz = a.z + rz * side * push;
    if (!walkable({ x: nx, z: nz })) continue;
    a.x = nx; a.z = nz; a.sidestep = true; a.path = findPath(a, goal); return;
  }
}

function arrive(sim: Sim, a: Actor) {
  const s = a.plan[0]; a.moving = false; a.path = []; a.direct = false; if (!s) return;
  a.seated = !!s.sit;
  if (s.face) a.facing = angleTo(a, s.face); else if (s.angle !== undefined) a.facing = s.angle;
  a.hold = Math.max(0.01, s.hold); a.activity = s.activity; if (!s.carry) a.carrying = false;
  if (s.say) say(sim, a.id, s.say, Math.max(3.5, Math.min(s.hold, 6)));
  if (s.deliver) putOnTray(sim, s.deliver);
}
const putOnTray = (sim: Sim, ids: string[]) => { for (const id of ids) if (!sim.tray.includes(id)) sim.tray.push(id); };
/** Proposal ids that someone is still carrying to the owner. */
export const carriedIds = (sim: Sim) => Object.values(sim.actors).flatMap((a) => a.plan.flatMap((s) => s.deliver ?? []));
function begin(sim: Sim, a: Actor) {
  const s = a.plan[0]; if (!s) return;
  a.carrying = !!s.carry; a.seated = false; a.direct = !!s.direct; a.path = s.direct ? [s.to] : findPath(a, s.to); a.hold = 0;
  if (a.path.length) { a.moving = true; a.activity = s.activity; } else arrive(sim, a);
}
function setPlan(sim: Sim, id: string, plan: Step[], busy = true) {
  const a = sim.actors[id]; if (!a) return;
  for (const s of a.plan) if (s.deliver) putOnTray(sim, s.deliver);            // a new scene interrupts a delivery: the document still ends up on the tray
  a.plan = plan; a.busy = busy; begin(sim, a);
}

/** Advance the office by dt seconds. */
export function step(sim: Sim, dt: number) {
  sim.t += dt; sim.bubbles = sim.bubbles.filter((b) => b.until > sim.t);
  for (const a of Object.values(sim.actors)) {
    if (a.moving) {
      let left = SPEED * dt;
      while (left > 0 && a.path.length) {
        const p = a.path[0], dx = p.x - a.x, dz = p.z - a.z, d = Math.hypot(dx, dz);
        if (d > 1e-6) a.facing = Math.atan2(dx, dz);                                 // face the way you walk
        if (d <= left) { a.x = p.x; a.z = p.z; a.path.shift(); left -= d; } else { a.x += (dx / d) * left; a.z += (dz / d) * left; left = 0; }
      }
      if (!a.path.length) arrive(sim, a); else avoidOthers(sim, a);
      continue;
    }
    a.hold -= dt; if (a.hold > 0) continue;
    a.plan.shift();
    if (!a.plan.length) { a.busy = false; if (a.id === OWNER.id) { a.hold = 5; a.facing = OWNER_SEAT.angle; continue; } a.plan = sim.wander ? wanderPlan(sim, a.id) : [deskStep(a.id, 4)]; }
    begin(sim, a);
  }
}
export const anyBusy = (sim: Sim) => Object.values(sim.actors).some((a) => a.busy);

// ---------- recorded events to scenes ----------
export interface OfficeEvent { id: string; t: string; type: string; source: string; handledBy: string[]; notices: string[]; data: Record<string, unknown> }
export type Directive =
  | { kind: "talk"; actors: string[]; lines: { actor: string; text: string }[] }
  | { kind: "deliver"; actor: string; text: string; proposalId?: string }  // walks a document to the owner's desk
  | { kind: "tray"; proposalId: string }                                   // a document from a sender without a desk simply appears on the tray
  | { kind: "visit"; actor: string; target: string; text: string }
  | { kind: "say"; actor: string; text: string }
  | { kind: "decision"; decision: "approved" | "rejected"; actor: string | null; what: string; proposalId?: string };

/** The scene for one recorded event. Pure: same event, same scene. Unknown events show a bubble on the desk that emitted them, or nothing. */
export function directivesForEvent(e: OfficeEvent, proposals: { id: string; agent: string }[] = []): Directive[] {
  const src = agentForActor(e.source)?.id ?? null, handlers = e.handledBy.map((h) => agentForActor(h)?.id).filter((x): x is string => !!x), note = e.notices[0];
  const d = e.data ?? {};
  switch (e.type) {
    case "inquiry.received":
      return [{ kind: "talk", actors: ["rfq", "memory", "followup"], lines: [{ actor: "rfq", text: "New inquiry received" }, { actor: "memory", text: note ?? "Buyer profile updated" }] }];
    case "quote.proposed": {
      const pid = typeof d.proposalId === "string" ? d.proposalId : undefined, known = !!pid && proposals.some((x) => x.id === pid);
      const out: Directive[] = known ? [] : [{ kind: "deliver", actor: src ?? "quote", text: "Quote drafted. Taking it to the owner.", ...(pid ? { proposalId: pid } : {}) }];   // a known proposal gets its own delivery scene
      if (handlers.includes("memory")) out.push({ kind: "say", actor: "memory", text: "Quote noted in the buyer profile" });
      return out;
    }
    case "proposal.decided": {
      const p = proposals.find((x) => x.id === d.proposalId), who = p ? agentForActor(p.agent)?.id ?? null : null;
      return [{ kind: "decision", decision: d.decision === "rejected" ? "rejected" : "approved", actor: who, what: actionLabel(String(d.actionType ?? "proposal")), ...(typeof d.proposalId === "string" ? { proposalId: d.proposalId } : {}) }];
    }
    case "freight.rate_added":
      return [{ kind: "talk", actors: ["logistics", "docs"], lines: [{ actor: "logistics", text: note ?? "New freight rate recorded" }] }];
    case "supplier.changed":
      return handlers.includes("procurement") ? [{ kind: "say", actor: "procurement", text: note ?? "Supplier change checked" }] : [];
    case "orders.at_risk":
      return [{ kind: "visit", actor: "procurement", target: "logistics", text: "Open orders depend on this supplier" }];
    case "shipment.decision_changed":
      return [{ kind: "visit", actor: "logistics", target: "orchestrator", text: "The cheapest shipping action changed" }];
    default:
      return src ? [{ kind: "say", actor: src, text: note ?? e.type.replace(/[._]/g, " ") }] : [];
  }
}

/** Put a scene into the office. Event scenes replace whatever the actors were doing; they wander again afterwards. */
export function applyDirective(sim: Sim, d: Directive) {
  if (d.kind === "say") { setPlan(sim, d.actor, [{ ...deskStep(d.actor, 5), say: d.text }]); return; }
  if (d.kind === "talk") {
    const seats = d.actors.map((id) => seatOf(id)), c = { x: seats.reduce((s, p) => s + p.x, 0) / seats.length, z: seats.reduce((s, p) => s + p.z, 0) / seats.length };
    d.actors.forEach((id) => {
      const s = seatOf(id), i = d.lines.findIndex((l) => l.actor === id), base: Step = { to: { x: s.x, z: s.z }, face: c, hold: 0.2, activity: "talking" };
      setPlan(sim, id, i < 0 ? [{ ...base, hold: 2 + d.lines.length * 2.5 }] : [{ ...base, hold: 0.2 + i * 2.2 }, { ...base, hold: 4.5, say: d.lines[i].text }]);
    });
    return;
  }
  if (d.kind === "tray") { putOnTray(sim, [d.proposalId]); return; }
  if (d.kind === "deliver") {
    const ids = d.proposalId ? [d.proposalId] : [], a = sim.actors[d.actor]; if (!a) { putOnTray(sim, ids); return; }
    const going = a.plan.find((s) => s.deliver); if (going) { going.deliver!.push(...ids); return; }       // already on the way: one trip, two documents
    const spot = OWNER_SPOTS.find((p) => !taken(sim, p, d.actor)) ?? OWNER_VISIT;
    setPlan(sim, d.actor, [{ ...deskStep(d.actor, 1.6), say: d.text }, { to: spot, face: OWNER_SEAT, hold: 3, carry: true, say: "For your approval", activity: "delivering" }, { to: spot, face: OWNER_SEAT, hold: 0.6, deliver: ids, activity: "delivering" }, deskStep(d.actor, 3)]);
    setPlan(sim, OWNER.id, [{ to: OWNER_SEAT, face: spot, hold: 16, activity: "desk" }]);
    return;
  }
  if (d.kind === "visit") {
    const spot = visitSpot(d.target);
    setPlan(sim, d.actor, [{ to: spot, face: seatOf(d.target), hold: 5, say: d.text, activity: "visiting" }, deskStep(d.actor, 3)]);
    setPlan(sim, d.target, [{ to: seatOf(d.target), face: spot, hold: 9, activity: "talking" }]);
    return;
  }
  // decision: the owner decided on Today; the office only shows that it was recorded
  if (d.proposalId) sim.tray = sim.tray.filter((id) => id !== d.proposalId);
  const target = d.actor ? seatOf(d.actor) : OWNER_VISIT;
  setPlan(sim, OWNER.id, [{ to: OWNER_SEAT, face: target, hold: 5, say: `${d.what}: ${d.decision} on Today`, activity: "desk" }]);
  if (d.actor) setPlan(sim, d.actor, [{ to: seatOf(d.actor), face: OWNER_SEAT, hold: 2.2, activity: "talking" }, { to: seatOf(d.actor), face: OWNER_SEAT, hold: 4, say: d.decision === "approved" ? "Approved. Noted." : "Rejected. Noted.", activity: "talking" }]);
}
