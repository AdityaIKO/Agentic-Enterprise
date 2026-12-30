/** The 14 agents: who they are, what they may do, and which names in the logs belong to them. Pure data and pure functions, safe for the browser.
 *  The offices are drawn in components/Stage.tsx; what everyone does now comes from lib/command/state.ts and lib/content/studio.ts. */
import { tierOf, type Tier } from "../tiers";

export type DivisionId = "intake" | "sales" | "sourcing" | "logistics" | "finance" | "marketing" | "orchestrator";
export interface OfficeAgent {
  id: string; name: string; division: DivisionId; role: string;
  /** Action names from tiers.ts this agent is associated with; the tier of each is looked up, never restated here. */
  actions: string[];
  /** Actor / agent strings used in proposals, the audit log and the event log that belong to this desk. */
  aliases: string[];
}

/** The 14 agents. */
export const AGENTS: OfficeAgent[] = [
  { id: "rfq", name: "RFQ", division: "intake", role: "Reads buyer messages and extracts grade, quantity, port and terms", actions: ["read", "extract", "classify"], aliases: ["RFQ agent", "RFQ"] },
  { id: "memory", name: "Customer memory", division: "intake", role: "Keeps one profile per buyer, updated from events", actions: ["summarise", "score", "retrieve"], aliases: ["Customer memory"] },
  { id: "followup", name: "Follow-up", division: "intake", role: "Drafts follow-ups for quiet buyers as proposals", actions: ["draft", "follow_up"], aliases: ["Follow-up agent", "Follow-up"] },
  { id: "quote", name: "Quote", division: "sales", role: "Prices an inquiry at the list price and drafts the offer", actions: ["draft", "send_quote"], aliases: ["Quote agent", "Quote", "Pricing"] },
  { id: "negotiation", name: "Negotiation", division: "sales", role: "Capped concessions, never below the floor; turns an agreed quote into an order proposal", actions: ["draft", "price_exception", "create_order", "disable_floor"], aliases: ["Negotiation agent", "Negotiation", "Sales agent"] },
  { id: "procurement", name: "Procurement", division: "sourcing", role: "Picks the supplier and drafts the purchase order", actions: ["score", "send_po"], aliases: ["Procurement agent", "Procurement"] },
  { id: "logistics", name: "Logistics", division: "logistics", role: "Closing-date and roll-over risk per shipment", actions: ["score", "note"], aliases: ["Logistics agent", "Logistics"] },
  { id: "docs", name: "Documents", division: "logistics", role: "HS code, document checklist, invoice and packing-list drafts", actions: ["draft", "classify"], aliases: ["Documents agent", "Documents", "Docs"] },
  { id: "finance", name: "Finance", division: "finance", role: "Unpaid invoices, reminder drafts, margin per order", actions: ["summarise", "send_reminder", "pay_supplier", "transfer_money"], aliases: ["Finance agent", "Finance"] },
  { id: "leads", name: "Lead finder", division: "marketing", role: "Scores importer leads and drafts outreach", actions: ["score", "send_outreach"], aliases: ["Lead finder", "Lead agent"] },
  { id: "content", name: "Content studio", division: "marketing", role: "Pictures, videos and captions from verified claims", actions: ["draft", "review_translation", "publish_content"], aliases: ["Content studio agent", "Content studio", "Linguist agent"] },
  { id: "marketing", name: "Marketing", division: "marketing", role: "Suggests where to spend the weekly ad budget", actions: ["score", "note"], aliases: ["Marketing agent", "Marketing"] },
  { id: "orchestrator", name: "Orchestrator", division: "orchestrator", role: "Routes a request to the best specialist; cannot approve or execute", actions: ["route", "send_without_approval"], aliases: ["Orchestrator", "Governance", "Agent updates"] },
  { id: "registry", name: "Lead registry", division: "intake", role: "One record and one ID per lead; keeps the stage current from evidence", actions: ["retrieve", "score", "note"], aliases: ["Lead registry"] },
];
export const agentById = (id: string) => AGENTS.find((a) => a.id === id);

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

/** Requests the agents take, and what they need. They are handled on the server (lib/office/ask.ts); the Orchestrator's talk on the first page uses them. */
export const ASK_MAX = 1200;
export const ASK_ENTRIES: Record<string, { title: string; placeholder: string; button: string; needsText: boolean }> = {
  orchestrator: { title: "Ask the Orchestrator who should handle something", placeholder: "e.g. the buyer wants a lower price, what do we do?", button: "Route it", needsText: true },
  rfq: { title: "Paste a buyer's inquiry", placeholder: "Paste the buyer's message here", button: "Read it", needsText: true },
  followup: { title: "Scan for quiet buyers now", placeholder: "", button: "Scan now", needsText: false },
  memory: { title: "Summarise a buyer", placeholder: "Buyer name", button: "Summarise", needsText: true },
  logistics: { title: "Explain a shipment's roll-over decision", placeholder: "Shipment id, e.g. SH-01 (empty = first open shipment)", button: "Explain", needsText: false },
};
/** Amounts of money are not shown where a quote is only mentioned. */
export const maskAmounts = (text: string) => text.replace(/\b(USD|IDR|EUR|Rp)\.?\s?\d(?:[\d.,]*\d)?/gi, "$1 ···").replace(/[$€]\s?\d(?:[\d.,]*\d)?/g, "$ ···");
