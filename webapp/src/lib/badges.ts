/** The small numbers in the menu, pure: only things that wait for you. */
import type { Store } from "./types";
import type { Badges } from "./nav";
import { awaitingOwner } from "./leads/conversation";
import { receivables } from "./agents/finance";

export function badges(s: Store): Badges {
  const safe = <T,>(f: () => T, or: T) => { try { return f(); } catch { return or; } };                 // a number in the menu must never break a page
  return {
    decide: s.proposals.filter((p) => p.status === "pending").length,
    waiting: safe(() => s.inquiries.filter((i) => i.status === "new" || i.clarify?.needed).length, 0),
    chats: safe(() => awaitingOwner(s).length, 0),
    due: safe(() => receivables(s).filter((r) => r.status === "overdue").length, 0),
    content: (s.contentDays ?? []).filter((d) => d.status === "awaiting-owner").length,
  };
}
