/** The shared contracts, frozen on 30 Nov 2026 (CONTRACTS.md explains each one). contracts.test.ts checks the code against these lists,
 *  so a change that breaks a contract fails CI. Lists only grow: add to them in the same pull request as the code, never remove or rename.
 *  Owner of this file: workstream 6. */

export const FROZEN_ON = "2026-11-30";

/** 1. Lead ID. */
export const LEAD_ID = /^LEAD-\d{4,}$/;

/** 2. Proposals: action types that existed at the freeze. New ones are added to tiers.ts (approval list) and here. */
export const ACTIONS_APPROVAL = ["send_quote", "create_order", "send_po", "send_outreach", "send_reminder", "publish_content", "note", "reply_to_buyer", "follow_up", "price_exception", "system_fix", "lead_status", "lead_merge", "vessel_update", "bl_review"];
export const ACTIONS_HARD_BLOCK = ["pay_supplier", "transfer_money", "change_bank_details", "delete_audit", "edit_audit", "impersonate_owner", "disable_floor", "raise_approval_limit", "send_without_approval"];
/** Approval types whose approval only records the owner's decision (he does the action himself), so governance.ts has no case for them. */
export const RECORD_ONLY = ["send_reminder", "publish_content", "reply_to_buyer", "price_exception"];

/** 3. Events: types that existed at the freeze. Names are domain.past_tense_verb, lower case. */
export const EVENTS = ["market.news", "outreach.answered", "inquiry.received", "quote.proposed", "proposal.decided", "freight.rate_added", "supplier.changed", "shipment.decision_changed", "orders.at_risk", "routine.completed", "content.brief", "content.ready", "content.packaged", "prospects.found"];
export const EVENT_NAME = /^[a-z]+(\.[a-z_]+)+$/;

/** 5. The store: required keys never change; every key added after the freeze is optional. */
export const STORE_REQUIRED = ["version", "leads", "suppliers", "products", "inquiries", "orders", "shipments", "invoices", "channels", "settings", "proposals", "audit", "today"];
export const STORE_OPTIONAL = ["freightRates", "events", "buyers", "shipmentDecisions", "rev", "contentAssets", "contentDays", "reliability", "leadRecords", "ads", "feedback", "agentRules", "routineRuns", "wa", "vessels", "blChecks", "platform", "sales"];
/** One top-level key per workstream for anything new (the existing keys above stay where they are). */
export const WORKSTREAM_KEYS: Record<string, string> = { ws1: "content", ws2: "sales", ws3: "ads", ws4: "logistics", ws5: "pricing", ws6: "platform" };

/** 6. Models: only these files talk to a model endpoint directly; everything else goes through the gateway's aiJson with withBrief. */
export const MODEL_TRANSPORT_FILES = ["src/lib/ai/gateway.ts", "src/lib/ai/media.ts", "src/lib/ai/plan.ts"];
