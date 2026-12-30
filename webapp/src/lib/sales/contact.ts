/** What changes where a company stands: the owner sent a letter himself, or chooses from the list on the page. The rules are in stand.ts. */
import type { Lead, Proposal, Store } from "../types";
import { audit } from "../store";
import { leadOfProspect, setStage } from "../agents/registry";
import { handLetter, lettersTo, nextAfter, outreachOf, plainStatus, plannedMail, STAND, wentOut } from "./stand";

/** The owner sent an approved letter himself. */
export function sentByHand(s: Store, p: Proposal, actor = "owner", at = new Date().toISOString(), seen?: Lead["outreach"][number]["seen"]): Lead {
  const l = s.leads.find((x) => x.id === outreachOf(p).leadId), step = outreachOf(p).step ?? 1; if (!l) throw new Error("This company is gone"); if (p.byHand?.state !== "open") throw new Error("This letter is not waiting for you any more");
  p.byHand = { ...p.byHand, state: "sent", at }; wentOut(l, { step, at, ...(seen ? { seen } : {}) }); audit(s, actor, "outreach.sent", `${l.companyName}, letter ${step}, sent by hand${seen ? ", seen under Sent" : ""}`); return l;
}
/** Everything that still waited for this company is closed: a decision about it would come too late. */
export function closeLetters(s: Store, l: Lead, why: string) {
  for (const p of lettersTo(s, l.id)) { if (p.status === "pending") { p.status = "rejected"; p.decidedAt = new Date().toISOString(); p.reason = { code: "other", text: why }; } else if (p.byHand?.state === "open") p.byHand = { ...p.byHand, state: "dropped" }; }
  for (const m of s.sales?.outbox ?? []) if (m.leadId === l.id && m.status === "waiting") { m.status = "stopped"; m.error = why; }
  l.nextAction = undefined;
}
/** The registry follows the company: back from "lost", or back to the start when the owner corrects a wrong click. Buyers who really wrote stay where their own words put them. */
function record(s: Store, l: Lead, to: Lead["status"], actor: string) {
  const r = leadOfProspect(s, l.id); if (!r || r.buyerId) return;
  if ((to === "new" || to === "contacted") && r.stage !== "new") setStage(s, r, "new", "corrected on the Lead finder", actor); else if (r.stage === "lost" && !["lost", "skip"].includes(to)) setStage(s, r, r.lastMain, "brought back on the Lead finder", actor);
}
/** The owner chooses where a company stands. */
export function setStand(s: Store, l: Lead, want: Lead["status"], actor = "owner"): void {
  const from = l.status, to = want === "verified" ? "new" : want, plan = plannedMail(s, l.id); if (to === from || (to === "new" && from === "verified")) return;
  if (plan?.status === "sending") throw new Error("A letter to them is being sent right now. Try again in a minute.");
  if (to === "new") {
    if (l.outreach.some((o) => o.mail)) throw new Error("KCMAS sent them a letter, so they stay under Contacted.");
    for (const p of lettersTo(s, l.id)) if (p.byHand?.state === "sent") p.byHand = { ...p.byHand, state: (outreachOf(p).step ?? 1) === 1 ? "open" : "dropped", at: undefined };      // the letter waits for him again
    record(s, l, to, actor); l.outreach = []; l.nextAction = undefined; l.status = plainStatus(l);
  } else if (to === "contacted") {
    if (plan && !l.outreach.length) throw new Error("KCMAS sends them a letter itself. They move to Contacted by themselves when it is out.");
    record(s, l, to, actor); if (!["new", "verified"].includes(from)) l.status = plainStatus(l); const hand = handLetter(s, l.id);
    if (hand) sentByHand(s, hand, actor); else if (!l.outreach.length) { closeLetters(s, l, "You wrote to them yourself"); wentOut(l, { step: 1, at: new Date().toISOString() }); } else { const o = l.outreach.at(-1)!; l.status = "contacted"; l.nextAction = nextAfter(o.step, o.at); }
  } else { closeLetters(s, l, to === "lost" || to === "skip" ? "You set this company aside" : "They answered"); record(s, l, to, actor); l.status = to; }
  const say = (x: Lead["status"]) => STAND[x === "verified" ? "new" : x]; audit(s, actor, "lead.stand", `${l.companyName}: ${say(from)} to ${say(l.status)}`);
}
