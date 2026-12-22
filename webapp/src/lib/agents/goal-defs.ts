/** Each agent's goal, its measures and what wins when goals pull apart. Plain data, so briefs.ts can use it without pulling in the measures. */
export interface Goal { goal: string; priority: string; measures: string[] }

/** Goals per brief id (see briefs.ts). */
export const GOALS: Record<string, Goal> = {
  rfq: { goal: "Every inquiry read correctly, so a quote can be made without going back to the buyer.", priority: "Leaving a field empty beats guessing it.", measures: ["rfq_complete", "approval"] },
  reader: { goal: "Every buyer message understood correctly the first time.", priority: "Correct beats complete: an unclear message gets a question, not a guess.", measures: ["eval_reading", "clarify_needed"] },
  thinker: { goal: "Our next message moves the buyer one step closer to an order.", priority: "Holding price and trust beats a quick reply.", measures: ["buyer_replies", "past_first_contact"] },
  reply: { goal: "A draft the owner can send as it is.", priority: "The playbook and the owner's numbers beat sounding persuasive.", measures: ["sent_as_is", "words_kept"] },
  registry: { goal: "Every lead has one current, correct record that every agent uses.", priority: "Asking the owner beats a wrong link, merge or 'lost'.", measures: ["unlinked_records", "open_duplicates", "stage_corrections"] },
  followup: { goal: "Restart quiet conversations without being pushy.", priority: "Respecting 'stop' and the buyer's pace beats one more reply.", measures: ["followup_replies", "approval"] },
  quote: { goal: "Win orders at the best margin above the floor.", priority: "The floor beats winning the order.", measures: ["quote_to_order", "floor_breaches", "approval"] },
  sales: { goal: "Win orders at the best margin above the floor.", priority: "The floor beats winning the order.", measures: ["avg_discount", "floor_breaches", "approval"] },
  procurement: { goal: "Every order supplied on time.", priority: "A reliable ready date beats a cheaper supplier.", measures: ["ready_on_time", "po_confirmed", "approval"] },
  logistics: { goal: "No shipment misses its vessel, and every B/L is right before it is issued.", priority: "Flagging early beats waiting for certainty.", measures: ["missed_closings", "high_risk_now", "bl_checked"] },
  vessel: { goal: "The owner and the buyer always know where the cargo is.", priority: "Saying 'last seen' beats a confident guess.", measures: ["sailed_tracked", "signal_fresh", "approval"] },
  finance: { goal: "Cash comes in on time.", priority: "Keeping the buyer relationship beats pressure.", measures: ["overdue", "paid_after_reminder", "approval"] },
  leads: { goal: "More qualified buyers in the pipeline.", priority: "Fit beats volume.", measures: ["tier_a", "lead_progress", "approval"] },
  researcher: { goal: "New companies every day that really could buy a container.", priority: "Five real buyers beat twenty names.", measures: ["prospects_kept", "prospects_confirmed"] },
  content: { goal: "Posts the owner approves without changes.", priority: "Verified claims beat a stronger line.", measures: ["content_first_time", "approval"] },
  marketing: { goal: "More inquiries for each dollar spent.", priority: "Exploring a little beats betting everything on last month's winner.", measures: ["rfq_per_100", "approval"] },
  customer: { goal: "An accurate, current picture of every buyer.", priority: "What the buyer said beats what we would like him to mean.", measures: ["profiles_read"] },
  freight: { goal: "A current freight estimate for every lane we sell to.", priority: "Saying the data is old beats a confident stale number.", measures: ["fresh_lanes"] },
  reliability: { goal: "The system stays up, safe and honest.", priority: "Asking before touching anything beats fixing fast.", measures: ["open_critical", "repairs_worked"] },
};

