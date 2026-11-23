/** Office floor plan: pure data and pure functions (no three.js, no store access) so it can be unit-tested.
 *  The Office page is a READ-ONLY picture of recorded app state. Nothing here approves, sends or changes anything.
 *  Open plan: one floor plate, no walls between divisions. The owner's room is the only enclosed space (glass).
 *  Units are metres on the floor: x runs left to right, z runs back (negative) to front (positive). */
import { tierOf, type Tier } from "../tiers";

export interface Pt { x: number; z: number }
export interface Rect { x0: number; z0: number; x1: number; z1: number }
/** Direction a person faces: S = towards the front (+z), N = back, E = +x, W = -x. */
export type Dir = "N" | "S" | "E" | "W";
export const DIR_ANGLE: Record<Dir, number> = { S: 0, E: Math.PI / 2, N: Math.PI, W: -Math.PI / 2 };
const DIR_VEC: Record<Dir, Pt> = { S: { x: 0, z: 1 }, N: { x: 0, z: -1 }, E: { x: 1, z: 0 }, W: { x: -1, z: 0 } };

export const FLOOR: Rect = { x0: -15, z0: -10, x1: 15, z1: 10 };

export type DivisionId = "intake" | "sales" | "sourcing" | "logistics" | "finance" | "marketing" | "orchestrator";
/** A division is marked only by a rug and a floor label. */
export interface Zone extends Rect { id: DivisionId; name: string }
export const ZONES: Zone[] = [
  { id: "intake", name: "Intake", x0: -13.2, z0: -7.6, x1: -6.8, z1: -2.4 },
  { id: "marketing", name: "Marketing", x0: -12.8, z0: -1.9, x1: -7.2, z1: 4.0 },
  { id: "sales", name: "Sales", x0: 5.8, z0: -8.0, x1: 10.2, z1: -2.9 },
  { id: "orchestrator", name: "Orchestrator", x0: -3.9, z0: -2.2, x1: 0.9, z1: 2.4 },
  { id: "sourcing", name: "Sourcing", x0: 2.9, z0: -1.9, x1: 6.3, z1: 1.9 },
  { id: "logistics", name: "Logistics", x0: 7.5, z0: -1.9, x1: 12.7, z1: 2.4 },
  { id: "finance", name: "Finance", x0: -8.2, z0: 4.8, x1: -4.2, z1: 8.4 },
];

export interface OfficeAgent {
  id: string; name: string; division: DivisionId; role: string;
  /** Action names from tiers.ts this agent is associated with; the tier of each is looked up, never restated here. */
  actions: string[];
  /** Actor / agent strings used in proposals, the audit log and the event log that belong to this desk. */
  aliases: string[];
  desk: Pt & { dir: Dir };
}

/** The 14 agents. Desks are standing desks; `dir` is the way the agent faces when working at it. */
export const AGENTS: OfficeAgent[] = [
  { id: "rfq", name: "RFQ", division: "intake", role: "Reads buyer messages and extracts grade, quantity, port and terms", actions: ["read", "extract", "classify"], aliases: ["RFQ agent", "RFQ"], desk: { x: -11.3, z: -5.5, dir: "S" } },
  { id: "memory", name: "Customer memory", division: "intake", role: "Keeps one profile per buyer, updated from events", actions: ["summarise", "score", "retrieve"], aliases: ["Customer memory"], desk: { x: -8.7, z: -5.5, dir: "S" } },
  { id: "followup", name: "Follow-up", division: "intake", role: "Drafts follow-ups for quiet buyers as proposals", actions: ["draft", "follow_up"], aliases: ["Follow-up agent", "Follow-up"], desk: { x: -10, z: -4.5, dir: "N" } },
  { id: "quote", name: "Quote", division: "sales", role: "Prices an inquiry at the list price and drafts the offer", actions: ["draft", "send_quote"], aliases: ["Quote agent", "Quote", "Pricing"], desk: { x: 8, z: -6, dir: "S" } },
  { id: "negotiation", name: "Negotiation", division: "sales", role: "Capped concessions, never below the floor; turns an agreed quote into an order proposal", actions: ["draft", "price_exception", "create_order", "disable_floor"], aliases: ["Negotiation agent", "Negotiation", "Sales agent"], desk: { x: 8, z: -5, dir: "N" } },
  { id: "procurement", name: "Procurement", division: "sourcing", role: "Picks the supplier and drafts the purchase order", actions: ["score", "send_po"], aliases: ["Procurement agent", "Procurement"], desk: { x: 4.6, z: 0.3, dir: "S" } },
  { id: "logistics", name: "Logistics", division: "logistics", role: "Closing-date and roll-over risk per shipment", actions: ["score", "note"], aliases: ["Logistics agent", "Logistics"], desk: { x: 9.6, z: 0.3, dir: "E" } },
  { id: "docs", name: "Documents", division: "logistics", role: "HS code, document checklist, invoice and packing-list drafts", actions: ["draft", "classify"], aliases: ["Documents agent", "Documents", "Docs"], desk: { x: 10.6, z: 0.3, dir: "W" } },
  { id: "finance", name: "Finance", division: "finance", role: "Unpaid invoices, reminder drafts, margin per order", actions: ["summarise", "send_reminder", "pay_supplier", "transfer_money"], aliases: ["Finance agent", "Finance"], desk: { x: -6, z: 6.5, dir: "E" } },
  { id: "leads", name: "Lead finder", division: "marketing", role: "Scores importer leads and drafts outreach", actions: ["score", "send_outreach"], aliases: ["Lead finder", "Lead agent"], desk: { x: -10.5, z: -0.3, dir: "E" } },
  { id: "content", name: "Content studio", division: "marketing", role: "Pictures, videos and captions from verified claims", actions: ["draft", "review_translation", "publish_content"], aliases: ["Content studio agent", "Content studio", "Linguist agent"], desk: { x: -10.5, z: 2.3, dir: "E" } },
  { id: "marketing", name: "Marketing", division: "marketing", role: "Suggests where to spend the weekly ad budget", actions: ["score", "note"], aliases: ["Marketing agent", "Marketing"], desk: { x: -9.5, z: 1.0, dir: "W" } },
  { id: "orchestrator", name: "Orchestrator", division: "orchestrator", role: "Routes a request to the best specialist; cannot approve or execute", actions: ["route", "send_without_approval"], aliases: ["Orchestrator", "Governance", "Agent updates"], desk: { x: -1.5, z: 0.4, dir: "S" } },
  { id: "registry", name: "Lead registry", division: "intake", role: "One record and one ID per lead; keeps the stage current from evidence", actions: ["retrieve", "score", "note"], aliases: ["Lead registry"], desk: { x: -12.4, z: -3.6, dir: "W" } },
];
export const agentById = (id: string) => AGENTS.find((a) => a.id === id);

// Owner's room: glass on all sides, a door in the wall that faces the office.
export const OWNER = { id: "owner", name: "Owner", aliases: ["owner"] };
export const OWNER_ROOM: Rect = { x0: 5.2, z0: 4.2, x1: 15, z1: 10 };
export const OWNER_DOOR = { x0: 6.2, x1: 7.9 };                        // gap in the wall at z = OWNER_ROOM.z0
export const APPROVAL_DESK: Rect = { x0: 9.1, z0: 6.3, x1: 12.5, z1: 7.7 };
export const OWNER_SEAT: Pt & { angle: number } = { x: 10.8, z: 5.85, angle: 0 };
/** Where an agent stands to hand over a document, and the tray on the desk where pending documents wait. */
export const OWNER_VISIT: Pt = { x: 8.4, z: 7.0 };
export const APPROVAL_TRAY: Pt = { x: 9.6, z: 7.0 };
/** Standing places in front of the approval desk, first one first, so two agents with documents do not stand on each other. */
export const OWNER_SPOTS: Pt[] = [OWNER_VISIT, { x: 8.0, z: 8.3 }, { x: 8.0, z: 5.7 }];

/** Desk footprint: 2.2 m wide, 1 m deep, long side across the way the agent faces. */
export function deskRect(d: Pt & { dir: Dir }): Rect { const ns = d.dir === "N" || d.dir === "S", hx = ns ? 1.1 : 0.5, hz = ns ? 0.5 : 1.1; return { x0: d.x - hx, z0: d.z - hz, x1: d.x + hx, z1: d.z + hz }; }
/** Where the agent stands to work, and the angle it faces then. */
export function seatOf(agentId: string): Pt & { angle: number } {
  if (agentId === OWNER.id) return OWNER_SEAT;
  const a = agentById(agentId); if (!a) throw new Error(`unknown agent ${agentId}`);
  const v = DIR_VEC[a.desk.dir]; return { x: a.desk.x - v.x * 0.95, z: a.desk.z - v.z * 0.95, angle: DIR_ANGLE[a.desk.dir] };
}
/** Where a visitor stands next to someone's working spot. */
export function visitSpot(agentId: string): Pt {
  const a = agentById(agentId); if (!a) throw new Error(`unknown agent ${agentId}`);
  const s = seatOf(agentId), v = DIR_VEC[a.desk.dir]; return { x: s.x - v.x * 0.5 + v.z * 1.1, z: s.z - v.z * 0.5 + v.x * 1.1 };
}

// Shared places
export const MEETING_TABLE: Rect = { x0: -3.5, z0: -7.0, x1: 0.5, z1: -5.4 };
export const MEETING_SPOTS: Pt[] = [{ x: -2.8, z: -7.5 }, { x: -0.2, z: -7.5 }, { x: -2.8, z: -4.9 }, { x: -0.2, z: -4.9 }, { x: -4.05, z: -6.2 }, { x: 1.05, z: -6.2 }];
// Coffee bar in the back right corner: a back counter on the wall (espresso machine, shelf) and a bar counter with stools on the office side.
export const COFFEE_BACK: Rect = { x0: 10.6, z0: -9.7, x1: 14.4, z1: -9.0 };
export const COFFEE_BAR: Rect = { x0: 10.8, z0: -7.6, x1: 14.2, z1: -6.9 };
/** Bar stools. `seat` is where a person sits (facing the bar); `approach` is the free spot in front of the stool they step from and back to. */
export const COFFEE_STOOLS: { seat: Pt; approach: Pt }[] = [11.4, 12.5, 13.6].map((x) => ({ seat: { x, z: -6.5 }, approach: { x, z: -5.75 } }));
/** The stools stand in a strip along the bar that counts as furniture, so nobody walks through them and they never narrow a walkway. */
export const COFFEE_STOOL_STRIP: Rect = { x0: COFFEE_BAR.x0, z0: COFFEE_BAR.z1, x1: COFFEE_BAR.x1, z1: -6.2 };
/** Standing places at the end of the bar. */
export const COFFEE_SPOTS: Pt[] = [{ x: 10.25, z: -7.3 }, { x: 10.25, z: -6.4 }];
export const SOFA: Rect = { x0: -14.6, z0: 6.0, x1: -13.6, z1: 9.0 };
export const LOUNGE_TABLE: Rect = { x0: -12.8, z0: 6.9, x1: -12.0, z1: 8.1 };
export const LOUNGE_SPOTS: Pt[] = [{ x: -11.3, z: 6.8 }, { x: -11.3, z: 8.2 }, { x: -12.4, z: 9.0 }];
export const LOUNGE_RUG: Rect = { x0: -14.7, z0: 5.3, x1: -10.6, z1: 9.6 };
/** The mission board hangs on the back wall, in the middle. */
export const BOARD = { x0: -7.8, x1: 4.2, y0: 0.75, y1: 4.05 };
export const PLANTS: Pt[] = [{ x: -14.2, z: -9.2 }, { x: -8.7, z: -9.3 }, { x: 5.0, z: -9.3 }, { x: 9.95, z: -9.3 }, { x: -14.2, z: 3.9 }, { x: 0.2, z: 9.2 }, { x: 14.2, z: 3.2 }, { x: 5.6, z: -3.2 }];

const sq = (p: Pt, h = 0.35): Rect => ({ x0: p.x - h, z0: p.z - h, x1: p.x + h, z1: p.z + h });
const W = 0.1;                                                          // half thickness of a glass wall
/** Everything people must walk around. */
export const OBSTACLES: Rect[] = [
  ...AGENTS.map((a) => deskRect(a.desk)), MEETING_TABLE, COFFEE_BACK, { ...COFFEE_BAR, z1: COFFEE_STOOL_STRIP.z1 }, SOFA, LOUNGE_TABLE, APPROVAL_DESK, ...PLANTS.map((p) => sq(p)),
  { x0: OWNER_ROOM.x0 - W, z0: OWNER_ROOM.z0, x1: OWNER_ROOM.x0 + W, z1: OWNER_ROOM.z1 },                 // left glass wall
  { x0: OWNER_ROOM.x0, z0: OWNER_ROOM.z0 - W, x1: OWNER_DOOR.x0, z1: OWNER_ROOM.z0 + W },                 // back glass wall, left of the door
  { x0: OWNER_DOOR.x1, z0: OWNER_ROOM.z0 - W, x1: OWNER_ROOM.x1, z1: OWNER_ROOM.z0 + W },                 // back glass wall, right of the door
];

const norm = (t: string) => t.trim().toLowerCase();
/** Which desk an actor string from the logs belongs to. The owner, "system" and unknown names return null. */
export function agentForActor(actor: string | undefined | null): OfficeAgent | null {
  if (!actor) return null; const n = norm(actor);
  return AGENTS.find((a) => a.aliases.some((x) => norm(x) === n)) ?? null;
}

export interface ActionTier { action: string; tier: Tier }
export const actionTiers = (a: OfficeAgent): ActionTier[] => a.actions.map((action) => ({ action, tier: tierOf(action) }));
/** Headline tier of a desk: "approval" when any of its allowed work needs the owner, else "auto". Hard-blocked actions are listed separately; they are never allowed. */
export function agentTier(a: OfficeAgent): Tier { return actionTiers(a).some((t) => t.tier === "approval") ? "approval" : "auto"; }

/** Plain names for proposal action types (shown on the board instead of proposal titles, which can contain prices). */
export const ACTION_LABEL: Record<string, string> = { send_quote: "Quote reply", create_order: "Order", send_po: "Purchase order", send_outreach: "Outreach message", follow_up: "Follow-up message",
  send_reminder: "Payment reminder", publish_content: "Content pack", note: "Note", price_exception: "Price exception", reply_to_buyer: "Reply to buyer", lead_status: "Lead status", lead_merge: "Lead merge", system_fix: "System repair" };
export const actionLabel = (type: string) => ACTION_LABEL[type] ?? type.replace(/_/g, " ");

/** Agents that take a request from the Office details card, and what the box says. The request itself is handled on the server (lib/office/ask.ts). */
export const ASK_MAX = 1200;
export const ASK_ENTRIES: Record<string, { title: string; placeholder: string; button: string; needsText: boolean }> = {
  orchestrator: { title: "Ask the Orchestrator who should handle something", placeholder: "e.g. the buyer wants a lower price, what do we do?", button: "Route it", needsText: true },
  rfq: { title: "Paste a buyer's inquiry", placeholder: "Paste the buyer's message here", button: "Read it", needsText: true },
  followup: { title: "Scan for quiet buyers now", placeholder: "", button: "Scan now", needsText: false },
  memory: { title: "Summarise a buyer", placeholder: "Buyer name", button: "Summarise", needsText: true },
  logistics: { title: "Explain a shipment's roll-over decision", placeholder: "Shipment id, e.g. SH-01 (empty = first open shipment)", button: "Explain", needsText: false },
};
