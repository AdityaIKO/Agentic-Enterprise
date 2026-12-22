/** Follow-up agent. Looks at every buyer in Customer memory and decides who should be contacted again, why, and with what draft.
 *  It never sends anything: each draft becomes a proposal ("follow_up", approval tier) that the owner approves, edits or rejects. Rules are explicit and bounded:
 *   - quote_nudge: a quote went out, nothing happened for QUIET.quote days.
 *   - reengage:    an interested buyer has been silent for QUIET.reengage days without a quote.
 *   - winback:     a lost buyer, once, after QUIET.winback days.
 *  The clock counts from the buyer's own last message (an inquiry or a logged reply), so a buyer who answered is not chased.
 *  When the conversation is logged both ways (leads/conversation.ts), it decides instead: no nudge while it is your turn; after you wrote, a nudge after 3 days
 *  once a price is on the table (7 days while still asking); a paused buyer is checked on when the pause ends; one win-back 30 days after a clear no.
 *  Limits: touches per buyer depend on intent (hot 3, warm 2, cold 1), at least GAP days between touches, a rejected draft snoozes the buyer for SNOOZE days,
 *  buyers with an injection flag or marked do-not-contact are skipped, and a pending follow-up blocks a second one. The draft never states a price or a promise. */
import type { BuyerProfile, Category, Store } from "../types";
import { CATEGORY_LABEL } from "./rfq";
import { allBuyers } from "./customer";
import { dealOf, STAGE_LABEL } from "../leads/conversation";
import { propose, audit, localDay } from "../store";

export const QUIET = { quote: 3, answer: 7, reengage: 14, winback: 30 };
export const GAP = 3, SNOOZE = 7, MAX_TOUCHES = { hot: 3, warm: 2, cold: 1 } as const;
export type FollowKind = "quote_nudge" | "reengage" | "winback";
export interface FollowCandidate { buyer: BuyerProfile; kind: FollowKind; inquiryId?: string; quietDays: number; why: string; draft: string; windowOpen: boolean; priority: number }

/** Calendar days between two dates. A timestamp counts as the local day it fell on, the same clock as s.today, so nothing is a day off before 7 am Jakarta. */
const dayDiff = (a: string, b: string) => { const day = (x: string) => Date.parse(x.includes("T") ? localDay(x) : x.slice(0, 10)); return Math.round((day(b) - day(a)) / 86400000); };
const last = (b: BuyerProfile, types: string[]) => [...b.timeline].reverse().find((x) => types.includes(x.type));

export function draftMessage(b: BuyerProfile, kind: FollowKind, topic: string, lang: "id" | "en") {
  const hi = lang === "id" ? `Selamat siang ${b.name},` : `Hello ${b.name},`;
  const body = {
    en: { quote_nudge: `I wanted to check whether you had a chance to review our offer for ${topic}. Happy to adjust quantity, packing or terms if that helps.`,
          reengage: `We spoke earlier about ${topic}. Are you still looking at this? We can update availability and shipping timing for you.`,
          winback: `It has been a while since your enquiry about ${topic}. If your plans changed, we would be glad to prepare a fresh offer.` },
    id: { quote_nudge: `Kami ingin menanyakan apakah penawaran untuk ${topic} sudah sempat Bapak/Ibu tinjau. Jumlah, kemasan atau syarat bisa kami sesuaikan.`,
          reengage: `Sebelumnya kita membahas ${topic}. Apakah masih dalam rencana? Kami dapat memperbarui ketersediaan dan jadwal pengiriman.`,
          winback: `Sudah cukup lama sejak pertanyaan Anda tentang ${topic}. Jika rencana berubah, kami siap menyiapkan penawaran baru.` },
  }[lang][kind];
  const bye = lang === "id" ? "Jika sudah tidak berminat, cukup balas dan kami tidak akan menghubungi lagi." : "If this is no longer relevant, just tell us and we will not follow up again.";
  return `${hi}\n\n${body}\n\n${bye}`;
}

export function followUpCandidates(s: Store): FollowCandidate[] {
  const pending = new Set(s.proposals.filter((p) => p.status === "pending" && p.action.type === "follow_up").map((p) => (p.action.data as { buyerId?: string }).buyerId));
  const out: FollowCandidate[] = [];
  for (const b of allBuyers(s)) {
    if (b.doNotContact || pending.has(b.id) || b.flags.some((f) => /injection/i.test(f)) || b.stage === "won" || b.stage === "repeat" && b.counts.orders > 0) continue;
    const fu = b.followups ?? []; const sent = fu.filter((f) => f.decision === "approved"); const lastFu = fu[fu.length - 1];
    if (sent.length >= MAX_TOUCHES[b.intent.level]) continue;
    if (lastFu && dayDiff(lastFu.t, s.today) < (lastFu.decision === "rejected" ? SNOOZE : GAP)) continue;
    const most = (m: Record<string, number>) => Object.entries(m).sort((x, y) => y[1] - x[1])[0]?.[0], pid = most(b.interests.products), cat = most(b.interests.categories) as Category | undefined;
    const topic = s.products.find((p) => p.id === pid)?.name ?? (cat && CATEGORY_LABEL[cat]) ?? "your charcoal enquiry";   // names a buyer knows, never our internal codes
    const lang: "id" | "en" = b.channels.some((c) => /indonesia/i.test(c)) || /\b(pak|bu|kami|tolong|harga)\b/i.test(b.timeline.map((x) => x.note).join(" ")) ? "id" : "en";
    const lastIn = last(b, ["inquiry"]); const windowOpen = lastIn ? Date.now() - Date.parse(lastIn.t) < 86400000 : false;
    const lastSeenQuote = last(b, ["quote-decision"]); const qApproved = lastSeenQuote && /approved/.test(lastSeenQuote.note);
    let kind: FollowKind | null = null, quiet = 0, why = "";
    const heard = last(b, ["inquiry", "reply"])?.t;                        // the buyer's own last message: a reply resets the clock
    const th = b.thread ?? [], lastMsg = th[th.length - 1];
    if (lastMsg) {                                                         // a logged conversation decides: whose turn, what stage
      const deal = dealOf(b); quiet = dayDiff(lastMsg.t, s.today);   // calendar days
      const lastBuyer = [...th].reverse().find((m) => m.from === "buyer");
      if (lastMsg.from === "buyer") continue;                              // your turn: listed as "waiting for your answer", never as a nudge
      if (deal.stage === "lost") { if (sent.length === 0 && quiet >= QUIET.winback) { kind = "winback"; why = `Said no (${deal.why.replace(/^buyer /, "")}) ${quiet} days ago; one win-back attempt allowed.`; } }
      else if (deal.stage === "paused") { if (!deal.until || deal.until <= s.today) { kind = "reengage"; why = `Paused since ${deal.t.slice(0, 10)} (${deal.why.replace(/^buyer /, "")}); time to check in.`; } }
      else if (deal.stage !== "asking" || (b.stage === "quoted" && qApproved)) { if (quiet >= QUIET.quote) { kind = "quote_nudge"; why = `You wrote ${quiet} days ago (${STAGE_LABEL[deal.stage]}); no answer since.`; } }
      else if (quiet >= QUIET.answer) { kind = "reengage"; why = `You wrote ${quiet} days ago; no answer since.`; }
      if (!kind) continue;
      const open = lastBuyer ? Date.now() - Date.parse(lastBuyer.t) < 86400000 : false;
      out.push({ buyer: b, kind, inquiryId: lastIn?.ref, quietDays: quiet, why, draft: draftMessage(b, kind, topic, lang), windowOpen: open, priority: b.intent.score * 10 + Math.min(quiet, 30) });
      continue;
    }
    if (b.stage === "quoted" && qApproved) {
      const since = heard && heard > lastSeenQuote!.t ? heard : lastSeenQuote!.t; quiet = dayDiff(since, s.today);
      if (quiet >= QUIET.quote) { kind = "quote_nudge"; why = since === lastSeenQuote!.t ? `Quote sent ${quiet} days ago, no reply or order since.` : `Quote sent ${dayDiff(lastSeenQuote!.t, s.today)} days ago; last reply ${quiet} days ago, no order since.`; }
    }
    else if (b.stage === "engaged" && b.intent.level !== "cold") { quiet = dayDiff(heard ?? b.lastSeen, s.today); if (quiet >= QUIET.reengage) { kind = "reengage"; why = `${b.intent.level} buyer silent for ${quiet} days.`; } }
    else if (b.stage === "lost" && sent.length === 0) { quiet = dayDiff(b.lastSeen, s.today); if (quiet >= QUIET.winback) { kind = "winback"; why = `Lost ${quiet} days ago; one win-back attempt allowed.`; } }
    if (!kind) continue;
    out.push({ buyer: b, kind, inquiryId: lastIn?.ref, quietDays: quiet, why, draft: draftMessage(b, kind, topic, lang), windowOpen, priority: b.intent.score * 10 + Math.min(quiet, 30) });
  }
  return out.sort((a, b) => b.priority - a.priority);
}

/** Files one proposal per candidate. The owner decides; nothing is sent from here. */
export function runFollowUps(s: Store, limit = 5, texts: Record<string, { text: string; meaning: string }> = {}) {
  const made = followUpCandidates(s).slice(0, limit).map((c) => ({ ...c, draft: texts[c.buyer.id]?.text ?? c.draft, meaning: texts[c.buyer.id]?.meaning })).map((c) => propose(s, {
    agent: "Follow-up agent", level: 2, title: `Follow up with ${c.buyer.name} (${c.kind.replace("_", " ")})`,
    summary: `${c.why} Intent ${c.buyer.intent.level} (${c.buyer.intent.score}).${c.meaning ? ` In English: ${c.meaning}` : ""}`,
    detail: `${c.draft}\n\n${c.windowOpen ? "WhatsApp: the buyer wrote within 24 h, a free-text reply is allowed." : "WhatsApp: the buyer's last message is older than 24 h. A free-text message may not be delivered; use an approved template or another channel."}`,
    action: { type: "follow_up", data: { buyerId: c.buyer.id, kind: c.kind, inquiryId: c.inquiryId, text: c.draft } },
  }));
  if (made.length) audit(s, "Follow-up agent", "followup.proposed", `${made.length} draft(s) for the owner`);
  return made;
}
