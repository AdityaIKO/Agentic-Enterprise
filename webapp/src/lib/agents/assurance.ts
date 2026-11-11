/** Operational assurance: the measurable evidence that autonomy is under control. Computed from the store, the audit log and the AI call log. */
import type { Store } from "../types";
import { auditIntact } from "../store";
import { aiLog, aiUsage } from "../ai/gateway";
import { TIERS } from "../tiers";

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
    tiers: { auto: TIERS.auto.length, approval: TIERS.approval.length, hardBlock: TIERS.hard_block.length },
  };
}
