/** Where a company stands with us. One rule for every page: "contacted" means a letter is really out. KCMAS sent it (outbox.ts), or the owner says that he
 *  sent it. A letter that is only approved is not a contact, so no second letter "we wrote to you some days ago" can follow a first one that never left.
 *  Pure: the pages and the start-up use it too. What the owner does is in contact.ts. */
import type { Lead, Proposal, Store } from "../types";
import type { OutMail } from "./types";
import { splitLetter } from "./letter";

type Data = Pick<Store, "leads" | "proposals" | "sales">;
export type Stand = "new" | "ok" | "hand" | "planned" | "contacted" | "replied" | "rfq" | "won" | "lost" | "skip";
export const STAND: Record<Stand, string> = { new: "not contacted", ok: "letter needs your OK", hand: "you send the letter", planned: "KCMAS sends it", contacted: "contacted", replied: "answered", rfq: "asked for a price", won: "won", lost: "lost", skip: "set aside" };
/** What the owner can choose himself; the other stands follow from the letters. */
export const CHOICES = ["contacted", "replied", "rfq", "won", "lost", "skip"] as const;
export const outreachOf = (p: Proposal) => p.action.data as { leadId?: string; step?: 1 | 2 | 3 };
export const lettersTo = (s: Data, leadId: string) => s.proposals.filter((p) => p.action.type === "send_outreach" && outreachOf(p).leadId === leadId);
/** Letters the owner said yes to and still has to send himself. */
export const handLetters = (s: Data) => s.proposals.filter((p) => p.action.type === "send_outreach" && p.status === "approved" && p.byHand?.state === "open" && !!p.detail);
export const handLetter = (s: Data, leadId: string) => handLetters(s).find((p) => outreachOf(p).leadId === leadId);
export const plannedMail = (s: Data, leadId: string) => s.sales?.outbox?.find((m) => m.leadId === leadId && (m.status === "waiting" || m.status === "sending"));
/** A letter to them is on its way through the house: it waits for the yes, for the owner's hand, or for its time. */
export const underWay = (s: Data, leadId: string) => lettersTo(s, leadId).some((p) => p.status === "pending") || !!handLetter(s, leadId) || !!plannedMail(s, leadId);
export function standOf(s: Data, l: Lead): Stand {
  if (l.status !== "new" && l.status !== "verified") return l.status;
  return plannedMail(s, l.id) ? "planned" : handLetter(s, l.id) ? "hand" : lettersTo(s, l.id).some((p) => p.status === "pending") ? "ok" : "new";
}
/** Somebody of theirs has heard from us, or spoke to us. */
export const isContacted = (l: Lead) => l.outreach.length > 0 || ["contacted", "replied", "rfq", "won"].includes(l.status);

/** The days until the next letter, counted from the one that went out. */
export const nextAfter = (step: number, at: Date | string): string | undefined => { const gap = [4, 6][step - 1]; return gap ? new Date(new Date(at).getTime() + gap * 86_400_000).toISOString().slice(0, 10) : undefined; };
/** A letter is out: the one place where a company becomes "contacted". */
export function wentOut(l: Lead, o: { step: number; at: string; mail?: string; seen?: Lead["outreach"][number]["seen"] }, next = true) {
  l.outreach = [...l.outreach.filter((x) => x.step !== o.step), o.mail ? o : { ...o, by: "owner" as const }].sort((a, b) => a.step - b.step);
  if (["new", "verified"].includes(l.status)) l.status = "contacted"; l.nextAction = next && l.status === "contacted" ? nextAfter(o.step, o.at) : undefined;
}
export const plainStatus = (l: Lead): Lead["status"] => (l.verification?.found ? "verified" : "new");

/** One line of the history with a company: a letter that went out, by whom, and what came back. */
const plainSubject = (t: string) => t.toLowerCase().replace(/^\s*((re|aw|fw|fwd|wg)\s*:\s*)+/i, "").replace(/\s+/g, " ").trim();
export interface Contact { step: number; at: string; way: "KCMAS" | "you"; to?: string; subject?: string; body?: string; unsure?: boolean; back?: boolean /* the address does not take mail */; answer?: OutMail["answer"] }
export function contactsOf(s: Data, l: Lead): Contact[] {
  const mails = (s.sales?.outbox ?? []).filter((m) => m.leadId === l.id && (m.status === "sent" || m.status === "unsure")), byMail = mails.map((m): Contact => ({ step: m.step, at: m.sentAt ?? m.at, way: "KCMAS", to: m.to, subject: m.subject, body: m.body, unsure: m.status === "unsure" || undefined, back: m.answer?.kind === "bounce" || undefined, answer: m.answer }));
  const byHand = l.outreach.filter((o) => !mails.some((m) => m.id === o.mail)).map((o): Contact => { const p = lettersTo(s, l.id).filter((x) => x.status === "approved" && (outreachOf(x).step ?? 1) === o.step && x.byHand?.state !== "dropped").at(-1), t = p?.detail ? splitLetter(p.detail) : null; const same = !o.seen || plainSubject(o.seen.subject) === plainSubject(t?.subject ?? "");
    return { step: o.step, at: o.at, way: o.mail ? "KCMAS" : "you", to: o.seen?.to, subject: o.seen?.subject || t?.subject, body: same ? t?.body : undefined /* he wrote something else than the approved letter */, answer: o.answer }; });
  return [...byMail, ...byHand].sort((a, b) => a.at.localeCompare(b.at));
}

/** Once after the update. Before, a yes already counted as "contacted", also when the owner had to send the letter himself, and so did a letter KCMAS had only
 *  planned. Those letters wait for him again, each with a button; nothing is written or sent. Returns how many. */
export function rightStands(s: Store): number {
  let n = 0; const box = s.sales?.outbox ?? [];
  for (const l of s.leads) {
    for (const m of box) if (m.leadId === l.id && (m.status === "waiting" || m.status === "sending")) l.outreach = l.outreach.filter((o) => o.mail !== m.id);
    const last = [...l.outreach].sort((a, b) => a.step - b.step).at(-1), all = lettersTo(s, l.id).filter((p) => p.status === "approved" && !p.byHand && !box.some((m) => m.proposalId === p.id));
    for (const p of all) {
      const step = outreachOf(p).step ?? 1, open = ["new", "verified", "contacted"].includes(l.status) && last?.step === step && !last.mail && p === all.filter((x) => (outreachOf(x).step ?? 1) === step).at(-1) && !lettersTo(s, l.id).some((x) => x.status === "pending" && (outreachOf(x).step ?? 1) > step);
      p.byHand = { state: open ? "open" : "sent", ...(open ? {} : { at: p.decidedAt }) }; if (open) { l.outreach = l.outreach.filter((o) => o !== last); l.nextAction = undefined; n++; }
    }
    if (l.status === "contacted" && !l.outreach.length && (handLetter(s, l.id) || plannedMail(s, l.id))) l.status = plainStatus(l);
  }
  return n;
}
