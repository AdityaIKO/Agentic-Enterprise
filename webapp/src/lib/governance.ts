import type { BuyerProfile, Order, Store } from "./types";
import { addOwnerMessage } from "./leads/conversation";
import { audit, localDay, uid } from "./store";
import { emit } from "./agents/bus";
import { applyFix } from "./ops/fixes";
import { syncLeads, getLead, setStage, mergeLeads, leadOfBuyer } from "./agents/registry";
import { buyerKey, buyerOf } from "./agents/customer";
import { missingYes, queue, sendCheck, type SendAsk } from "./mail/outbox";
import { offerFor, offTopic } from "./sales/offer";
import { editableText, recordFeedback, similarity, codeLabel, type RejectCode } from "./feedback";

export interface DecideOpts { confirmLarge?: boolean; reason?: { code: RejectCode; text?: string }; editedText?: string; system?: boolean; send?: SendAsk /* KCMAS sends the letter itself */ }

/** An approved message counts as sent, so the conversation knows it is the buyer's turn and a follow-up comes when he stays silent. Logged once, also when
 *  the owner logs the same text himself. Only for buyers whose conversation is kept. */
function logSent(s: Store, b: BuyerProfile | undefined, text?: string) { if (b?.thread?.length && text?.trim() && !b.thread.slice(-6).some((m) => m.from === "owner" && m.text.trim() === text.trim())) addOwnerMessage(s, b, text, { channel: "approved" }); }

/** Executes an approved proposal. Agents never call this themselves: only a human decision does. */
export function decide(s: Store, id: string, decision: "approved" | "rejected", actor = "owner", opts: DecideOpts = {}) {
  const p = s.proposals.find((x) => x.id === id);
  if (!p) throw new Error("proposal not found");
  if (p.status !== "pending") throw new Error("proposal already decided");
  if (decision === "approved" && p.large && !opts.confirmLarge) throw new Error("Large order: tick the second confirmation (buyer credit, supplier capacity, down payment) before approving.");
  const edited = decision === "approved" ? opts.editedText?.trim() : undefined, before = editableText(p);
  if (edited !== undefined) {
    if (before === undefined) throw new Error("This proposal cannot be edited here.");
    if (!edited) throw new Error("The edited text is empty.");
  }
  // a letter: everything is checked before anything changes, so a refusal leaves the proposal as it was
  const letter = p.action.type === "send_outreach" && decision === "approved" ? s.leads.find((x) => x.id === (p.action.data as { leadId?: string }).leadId) : undefined, step = ((p.action.data as { step?: number })?.step ?? 1) as 1 | 2 | 3;
  if (letter && edited === undefined && p.detail && offTopic(p.detail, offerFor(letter))) throw new Error("This letter is about another charcoal than this company sells. KCMAS writes it again; look again in a few minutes, or change it yourself with Edit first.");
  if (opts.send && decision === "approved") { if (!letter) throw new Error("KCMAS cannot send this one itself."); const why = missingYes(sendCheck(s, letter, edited ?? p.detail ?? "", step), opts.send); if (why) throw new Error(why); }
  p.status = decision; p.decidedAt = new Date().toISOString();
  if (decision === "rejected") p.reason = opts.reason ?? { code: "other" };
  const changed = edited !== undefined && edited !== before!.trim();
  if (changed) { p.editedFrom = before; p.detail = edited; const d0 = p.action.data as Record<string, unknown>; if (["follow_up", "vessel_update", "bl_review"].includes(p.action.type) && d0) d0.text = edited; }
  audit(s, actor, `proposal.${decision}`, `${p.id}: ${p.title}${decision === "rejected" ? ` (reason: ${codeLabel(p.reason?.code)}${p.reason?.text ? `, ${p.reason.text.slice(0, 120)}` : ""})` : changed ? " (edited by the owner before approving)" : ""}`);
  if (!opts.system) {                                       // the owner's feedback, per agent; system expiry is not feedback
    if (decision === "rejected") recordFeedback(s, { agent: p.agent, kind: "rejected", proposalId: p.id, code: p.reason!.code, text: p.reason!.text, before });
    else if (changed) recordFeedback(s, { agent: p.agent, kind: "edited", proposalId: p.id, before, after: edited, similarity: Math.round(similarity(before!, edited!) * 100) / 100 });
    else if (p.redraftOf) recordFeedback(s, { agent: p.agent, kind: "redraft_approved", proposalId: p.id, after: p.detail });
  }
  const pd = p.action.data as Record<string, any>;
  if (decision === "rejected") { emit(s, "proposal.decided", actor, { proposalId: p.id, actionType: p.action.type, decision, inquiryId: pd?.inquiryId, buyerId: pd?.buyerId, kind: pd?.kind }); syncLeads(s); return p; }
  const a = p.action; const d = a.data as Record<string, any>;
  switch (a.type) {
    case "send_quote": {
      const inq = s.inquiries.find((i) => i.id === d.inquiryId); if (inq) inq.status = "quoted";
      logSent(s, inq ? buyerOf(s, inq) : undefined, p.detail);
      break;
    }
    case "create_order": {
      const o = d.order as Order;
      if (s.orders.some((x) => x.id === o.id)) o.id = nextOrderId(s);        // two orders proposed at the same time must not share a number
      const inq0 = s.inquiries.find((i) => i.id === d.inquiryId);           // one lead ID from inquiry to order, invoice and shipment
      if (inq0) { o.inquiryId ??= inq0.id; o.buyerId ??= (buyerOf(s, inq0)?.id ?? buyerKey(inq0).id); o.leadId ??= inq0.leadId ?? leadOfBuyer(s, o.buyerId)?.id; }
      s.orders.unshift(o);
      s.invoices.push({ id: `INV-${o.id.replace("SO-", "")}-DP`, orderId: o.id, kind: "DP", amountUsd: Math.round(o.qtyT * o.priceUsdT * o.dpPercent / 100), due: localDay(new Date(Date.now() + 5 * 86400000)), paid: false });
      const inq = s.inquiries.find((i) => i.id === d.inquiryId); if (inq) inq.status = "won";
      audit(s, "system", "order.created", o.id);
      break;
    }
    case "send_po": {
      const o = s.orders.find((x) => x.id === d.orderId);
      if (o) { o.supplierId = d.supplierId; o.poStatus = "sent"; if (o.status === "confirmed") o.status = "sourcing"; }
      break;
    }
    case "send_outreach": {
      const l = s.leads.find((x) => x.id === d.leadId);
      if (l && opts.send) { queue(s, p, l, step, opts.send); break; }
      if (l) {
        l.outreach.push({ step: d.step, at: new Date().toISOString() });
        if (["new", "verified"].includes(l.status)) l.status = "contacted";
        const next = [0, 4, 10][d.step] as number | undefined;
        l.nextAction = next !== undefined && d.step < 3 ? new Date(Date.now() + (next - [0, 4, 10][d.step - 1]) * 86400000).toISOString().slice(0, 10) : undefined;
      }
      audit(s, "system", "outreach.recorded", `${d.leadId} step ${d.step} approved. You send it (copy the text) or through an integration you connect.`);
      break;
    }
    case "follow_up":
      logSent(s, s.buyers?.[d.buyerId], String(d.text ?? ""));
      audit(s, "system", "follow_up.recorded", `${p.id} approved. You send the message yourself (copy the text) or through an integration you connect.`);
      break;
    case "system_fix":                                       // a Division 7 repair: runs now, checked again at the next reliability run
      audit(s, "system", "system_fix.recorded", `${p.id}: ${applyFix(s, d.key, d.fixId)}`);
      break;
    case "send_reminder": case "publish_content": case "note":
      audit(s, "system", `${a.type}.recorded`, `${p.id} approved. Sending is done by you (copy the text) or by an integration you connect.`);
      break;
    case "lead_status": {                                    // the owner agreed to move a lead backwards (to lost)
      const r = getLead(s, d.leadId); if (r) setStage(s, r, d.to, `${d.reason} (you approved ${p.id})`, actor);
      break;
    }
    case "lead_merge": mergeLeads(s, d.keep, d.drop); break;
    case "vessel_update": {                                  // the tracker saw a milestone: the owner agrees with the status and sends the buyer update himself
      const sh = s.shipments.find((x) => x.id === d.shipmentId);
      if (sh && d.to && sh.status !== d.to) { sh.status = d.to; audit(s, "system", "shipment.status", `${sh.id}: ${d.to} (AIS milestone, you approved ${p.id})`); }
      if (sh && d.to === "sailed") { const o = s.orders.find((x) => x.id === sh.orderId); if (o && o.status !== "closed") o.status = "shipped"; }
      audit(s, "system", "vessel_update.recorded", `${p.id} approved. You send the buyer update yourself (copy the text).`);
      break;
    }
    case "bl_review": {                                      // accepted: the B/L counts as done; not accepted: the owner sends the correction request
      const sh = s.shipments.find((x) => x.id === d.shipmentId);
      if (sh && d.accept) { if (!sh.docsDone.some((x) => /^bill of lading/i.test(x))) sh.docsDone.push("Bill of lading"); if (d.blNo) sh.blNo = d.blNo; const v = s.vessels?.[sh.id]; if (v && d.blNo) v.bl = d.blNo; }
      audit(s, "system", "bl_review.recorded", d.accept ? `${p.id}: B/L marked done on ${d.shipmentId}` : `${p.id} approved. You send the correction request to the forwarder (copy the text).`);
      break;
    }
    default: break;
  }
  syncLeads(s);
  emit(s, "proposal.decided", actor, { proposalId: p.id, actionType: a.type, decision, inquiryId: d?.inquiryId, buyerId: d?.buyerId, orderId: d?.order?.id, kind: d?.kind });
  return p;
}

/** Proposals nobody decided on for 21 days are closed (rejected, reason "not now") so old drafts with old facts cannot be approved by mistake.
 *  This is the system, not the owner: it is not counted as the owner's feedback and gets no redraft. Returns the closed ids. */
export const EXPIRE_DAYS = 21;
export function expireStale(s: Store, now = Date.now()): string[] {
  const old = s.proposals.filter((p) => p.status === "pending" && now - Date.parse(p.createdAt) > EXPIRE_DAYS * 86400000);
  for (const p of old) { decide(s, p.id, "rejected", "system (expired)", { system: true, reason: { code: "timing", text: `No decision in ${EXPIRE_DAYS} days; closed so old facts are not approved by mistake.` } }); p.redraftNote = "Expired, not redrafted. The agent makes a fresh one when it is needed again."; }
  return old.map((p) => p.id);
}

export function nextOrderId(s: Store) {
  const n = [...s.orders.map((o) => o.id), ...s.proposals.filter((p) => p.status === "pending" && p.action.type === "create_order").map((p) => (p.action.data as { order?: Order }).order?.id ?? "")].map((id) => parseInt(id.replace("SO-", ""), 10)).filter((x) => !isNaN(x));
  return `SO-${(n.length ? Math.max(...n) : 2400) + 1}`;
}
export { uid };
