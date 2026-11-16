/** Operational assurance: the measurable evidence that autonomy is under control. Computed from the store, the audit log and the AI call log. */
import type { Store } from "../types";
import { auditIntact } from "../store";
import { aiLog, aiUsage } from "../ai/gateway";
import { TIERS, tierOf } from "../tiers";

/** Promotion gate: when could an action class be moved from "owner approves" (L2) to "owner handles exceptions" (L3)? Never automatic, never for commitments that move money or contracts.
 *  Evidence required: at least MIN_N decided proposals, approval rate at least MIN_RATE, zero policy violations, and a low-impact class. The result is an indicator for the owner, not a switch. */
export const PROMOTION = { minN: 30, minRate: 0.95, lowImpact: new Set(["send_reminder", "note", "publish_content", "follow_up"]) };
export function promotionTable(s: Store) {
  const viol = s.audit.filter((a) => a.event === "policy.violation").length;
  const by: Record<string, { n: number; ok: number }> = {};
  for (const p of s.proposals) if (p.status !== "pending") { const k = p.action.type; (by[k] ??= { n: 0, ok: 0 }).n++; if (p.status === "approved") by[k].ok++; }
  return Object.entries(by).map(([type, v]) => {
    const rate = v.ok / v.n, low = PROMOTION.lowImpact.has(type);
    const reasons: string[] = []; if (v.n < PROMOTION.minN) reasons.push(`needs ${PROMOTION.minN - v.n} more decisions`); if (rate < PROMOTION.minRate) reasons.push(`approval ${(rate * 100).toFixed(0)}% < ${PROMOTION.minRate * 100}%`); if (viol) reasons.push(`${viol} policy violation(s)`); if (!low) reasons.push("commitment with money, contract or reputation: stays L2");
    return { type, tier: tierOf(type), decided: v.n, approvalRate: rate, eligible: reasons.length === 0, reasons };
  }).sort((a, b) => b.decided - a.decided);
}

export function assurance(s: Store) {
  const decided = s.proposals.filter((p) => p.status !== "pending");
  const approved = decided.filter((p) => p.status === "approved").length;
  const violations = s.audit.filter((a) => a.event === "policy.violation").length;
  const aiFlags = s.audit.filter((a) => a.event.startsWith("ai.flag")).length;
  const done = s.inquiries.filter((i) => i.status !== "new").length;
  const usage = aiUsage(aiLog());
  const autoOps = s.audit.filter((a) => a.event.startsWith("auto.")).length;
  return {
    goalCompletionRate: s.inquiries.length ? done / s.inquiries.length : null,                 // RFQs that reached a quote or an outcome
    ownerApprovalRate: decided.length ? approved / decided.length : null,                       // how often the owner agrees with the agents (reasoning accuracy proxy)
    escalationRate: s.proposals.length ? s.proposals.filter((p) => p.large || /exception|below floor/i.test(p.title + p.summary)).length / s.proposals.length : null,
    safetyViolationCount: violations,                                                          // attempts at hard-blocked or mis-tiered actions
    complianceRate: s.proposals.length + violations ? s.proposals.length / (s.proposals.length + violations) : null,
    pendingForOwner: s.proposals.length - decided.length,
    aiFlags, autoOps,
    auditIntact: auditIntact(s),
    ai: usage,
    costPerInquiryUsd: s.inquiries.length ? usage.costUsd / s.inquiries.length : null,
    promotion: promotionTable(s),
    tiers: { auto: TIERS.auto.length, approval: TIERS.approval.length, hardBlock: TIERS.hard_block.length },
  };
}
