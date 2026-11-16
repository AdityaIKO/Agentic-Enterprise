/** Follow-up agent. Looks at every buyer in Customer memory and decides who should be contacted again, why, and with what draft.
 *  It never sends anything: each draft becomes a proposal ("follow_up", approval tier) that the owner approves, edits or rejects. Rules are explicit and bounded:
 *   - quote_nudge: a quote went out, nothing happened for QUIET.quote days.
 *   - reengage:    an interested buyer has been silent for QUIET.reengage days without a quote.
 *   - winback:     a lost buyer, once, after QUIET.winback days.
 *  Limits: touches per buyer depend on intent (hot 3, warm 2, cold 1), at least GAP days between touches, a rejected draft snoozes the buyer for SNOOZE days,
 *  buyers with an injection flag or marked do-not-contact are skipped, and a pending follow-up blocks a second one. The draft never states a price or a promise. */
import type { BuyerProfile, Store } from "../types";
import { allBuyers } from "./customer";
import { propose, audit } from "../store";

export const QUIET = { quote: 3, reengage: 14, winback: 30 };
export const GAP = 3, SNOOZE = 7, MAX_TOUCHES = { hot: 3, warm: 2, cold: 1 } as const;
export type FollowKind = "quote_nudge" | "reengage" | "winback";
export interface FollowCandidate { buyer: BuyerProfile; kind: FollowKind; inquiryId?: string; quietDays: number; why: string; draft: string; windowOpen: boolean; priority: number }

const dayDiff = (a: string, b: string) => Math.floor((new Date(b).getTime() - new Date(a).getTime()) / 86400000);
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
    const topic = [b.interests.products, b.interests.categories].map((m) => Object.keys(m)[0]).find(Boolean) ?? "your charcoal enquiry";
    const lang: "id" | "en" = b.channels.some((c) => /indonesia/i.test(c)) || /\b(pak|bu|kami|tolong|harga)\b/i.test(b.timeline.map((x) => x.note).join(" ")) ? "id" : "en";
    const lastIn = last(b, ["inquiry"]); const windowOpen = lastIn ? (new Date(s.today).getTime() - new Date(lastIn.t).getTime()) < 86400000 : false;
    const lastSeenQuote = last(b, ["quote-decision"]); const qApproved = lastSeenQuote && /approved/.test(lastSeenQuote.note);
    let kind: FollowKind | null = null, quiet = 0, why = "";
    if (b.stage === "quoted" && qApproved) { quiet = dayDiff(lastSeenQuote!.t, s.today); if (quiet >= QUIET.quote) { kind = "quote_nudge"; why = `Quote sent ${quiet} days ago, no reply or order since.`; } }
    else if (b.stage === "engaged" && b.intent.level !== "cold") { quiet = dayDiff(b.lastSeen, s.today); if (quiet >= QUIET.reengage) { kind = "reengage"; why = `${b.intent.level} buyer silent for ${quiet} days.`; } }
    else if (b.stage === "lost" && sent.length === 0) { quiet = dayDiff(b.lastSeen, s.today); if (quiet >= QUIET.winback) { kind = "winback"; why = `Lost ${quiet} days ago; one win-back attempt allowed.`; } }
    if (!kind) continue;
    out.push({ buyer: b, kind, inquiryId: lastIn?.ref, quietDays: quiet, why, draft: draftMessage(b, kind, topic, lang), windowOpen, priority: b.intent.score * 10 + Math.min(quiet, 30) });
  }
  return out.sort((a, b) => b.priority - a.priority);
}

/** Files one proposal per candidate. The owner decides; nothing is sent from here. */
export function runFollowUps(s: Store, limit = 5) {
  const made = followUpCandidates(s).slice(0, limit).map((c) => propose(s, {
    agent: "Follow-up agent", level: 2, title: `Follow up with ${c.buyer.name} (${c.kind.replace("_", " ")})`,
    summary: `${c.why} Intent ${c.buyer.intent.level} (${c.buyer.intent.score}).`,
    detail: `${c.draft}\n\n${c.windowOpen ? "WhatsApp: the buyer wrote within 24 h, a free-text reply is allowed." : "WhatsApp: the buyer's last message is older than 24 h. A free-text message may not be delivered; use an approved template or another channel."}`,
    action: { type: "follow_up", data: { buyerId: c.buyer.id, kind: c.kind, inquiryId: c.inquiryId, text: c.draft } },
  }));
  if (made.length) audit(s, "Follow-up agent", "followup.proposed", `${made.length} draft(s) for the owner`);
  return made;
}
