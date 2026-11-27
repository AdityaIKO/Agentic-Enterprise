/** Pure tier definitions (no imports) so store.ts and the policy module can both use them without a cycle. */
export type Tier = "auto" | "approval" | "hard_block";

const AUTO = new Set(["read", "classify", "summarise", "draft", "score", "retrieve", "extract", "review_translation", "route"]);
const APPROVAL = new Set(["send_quote", "create_order", "send_po", "send_outreach", "send_reminder", "publish_content", "note", "reply_to_buyer", "follow_up", "price_exception", "system_fix", "lead_status", "lead_merge", "vessel_update", "bl_review"]);
const HARD = new Set(["pay_supplier", "transfer_money", "change_bank_details", "delete_audit", "edit_audit", "impersonate_owner", "disable_floor", "raise_approval_limit", "send_without_approval"]);

export function tierOf(action: string): Tier {
  if (HARD.has(action)) return "hard_block";
  if (APPROVAL.has(action)) return "approval";
  if (AUTO.has(action)) return "auto";
  return "approval";                         // unknown actions are treated as commitments: safest default
}

export class PolicyViolation extends Error { constructor(public action: string, public tier: Tier) { super(`Action "${action}" is ${tier === "hard_block" ? "hard-blocked: agents may never do it" : "not allowed here"}.`); } }


export const TIERS = { auto: [...AUTO], approval: [...APPROVAL], hard_block: [...HARD] };
