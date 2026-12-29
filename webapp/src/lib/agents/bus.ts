/** Agent event layer: how agents learn what the others did.
 *  Agents stay pure functions. When something happens (an inquiry arrives, a quote is proposed, a proposal is decided, a freight quote is added, a supplier changes), the caller
 *  emits a typed event. Every subscribed agent reacts, may add notices for the owner, and may emit follow-up events. Events are stored (last 500), so "what changed and who reacted"
 *  can be read on the Activity page. Handlers only READ, UPDATE MEMORY and RAISE NOTICES: anything that commits the business is still a proposal for the owner (see actionPolicy).
 *  Loop guard: follow-up events stop at depth 3. A failing handler never blocks the others; it is logged. */
import type { AgentEvent, Store } from "../types";
import { audit, uid } from "../store";
import { onInquiry, onQuote, onDecision, buyers } from "./customer";
import { shipmentRisk } from "./logistics";
import { estimateFreight } from "./freight";
import { buildGraph, ordersAffectedBySupplier } from "../ai/kg";

export type EventType = "market.news" | "outreach.answered" | "inquiry.received" | "quote.proposed" | "proposal.decided" | "freight.rate_added" | "supplier.changed" | "shipment.decision_changed" | "orders.at_risk" | "routine.completed" | "content.brief" | "content.ready" | "content.packaged" | "prospects.found";
export interface Handler { agent: string; on: EventType[]; run: (s: Store, e: AgentEvent, emit: (t: EventType, d: Record<string, unknown>) => void) => string[] | void }

export const HANDLERS: Handler[] = [
  { agent: "Customer memory", on: ["inquiry.received", "quote.proposed", "proposal.decided"], run: (s, e) => {
    const d = e.data as any;
    if (e.type === "inquiry.received") { const inq = s.inquiries.find((i) => i.id === d.inquiryId); if (!inq) return; const b = onInquiry(s, inq); if (b.intent.level !== "hot" || b.hotNoticedOn === s.today) return []; b.hotNoticedOn = s.today; return [`Hot buyer ${b.code ?? ""}: ${b.name} (intent ${b.intent.score}). Reply soon.`.replace("  ", " ")]; }   // one hot-buyer notice per buyer per day
    if (e.type === "quote.proposed") { onQuote(s, d.inquiryId, e.t); return; }
    onDecision(s, { type: d.actionType, decision: d.decision, inquiryId: d.inquiryId, buyerId: d.buyerId, orderId: d.orderId, kind: d.kind }, e.t); } },
  { agent: "Logistics", on: ["freight.rate_added"], run: (s, e, emit) => {
    s.shipmentDecisions ??= {}; const notes: string[] = [];
    for (const sh of s.shipments) {
      if (sh.status === "arrived") continue; const o = s.orders.find((x) => x.id === sh.orderId); if (!o) continue;
      const r = shipmentRisk(sh, o, s.today, estimateFreight(s, o.destination, o.container, s.today, undefined, o.country)); const prev = s.shipmentDecisions[sh.id]; s.shipmentDecisions[sh.id] = r.decision.chosen;
      if (prev && prev !== r.decision.chosen) { notes.push(`${sh.id} (${o.buyer}): with the new freight rate the cheapest action changed from "${prev}" to "${r.decision.chosen}".`); emit("shipment.decision_changed", { shipmentId: sh.id, from: prev, to: r.decision.chosen }); }
    }
    return notes; } },
  { agent: "Procurement", on: ["supplier.changed"], run: (s, e, emit) => {
    const d = e.data as any; const sup = s.suppliers.find((x) => x.id === d.supplierId); if (!sup) return;
    if (sup.active && (d.reliability === undefined || d.reliability >= 0.8)) return;
    const hit = ordersAffectedBySupplier(buildGraph(s), sup.id).filter((n) => { const o = s.orders.find((x) => x.id === n.id); return o && !["shipped", "closed"].includes(o.status); });
    if (!hit.length) return;
    emit("orders.at_risk", { supplierId: sup.id, orders: hit.map((n) => n.id) });
    return [`${sup.name} is ${sup.active ? "less reliable" : "inactive"}: ${hit.length} open order(s) depend on it (${hit.map((n) => n.id).join(", ")}). Check backup suppliers.`]; } },
];

export function emit(s: Store, type: EventType, source: string, data: Record<string, unknown> = {}, depth = 0): AgentEvent {
  const e: AgentEvent = { id: uid("EV"), t: new Date().toISOString(), type, source, data, handledBy: [], notices: [] };
  (s.events ??= []).push(e); if (s.events.length > 500) s.events.splice(0, s.events.length - 500);
  for (const h of HANDLERS) {
    if (!h.on.includes(type)) continue;
    try {
      const notes = h.run(s, e, (t, d) => { if (depth < 3) emit(s, t, h.agent, d, depth + 1); });
      e.handledBy.push(h.agent); if (notes) e.notices.push(...notes);
    } catch (err) { audit(s, h.agent, "event.handler_failed", `${type}: ${err instanceof Error ? err.message : String(err)}`); }
  }
  return e;
}

/** Notices from recent events for the owner's briefing. */
export function recentNotices(s: Store, n = 8) { return [...(s.events ?? [])].reverse().filter((e) => e.notices.length).slice(0, n).flatMap((e) => e.notices.map((t) => ({ text: t, event: e.type, at: e.t, source: e.source }))).slice(0, n); }
export { buyers };
