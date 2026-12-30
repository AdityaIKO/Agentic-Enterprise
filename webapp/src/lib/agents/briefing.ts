import { handLetters, standOf } from "../sales/stand";
import { lastsDays } from "../ads/live";
import type { Store } from "../types";
import { receivables, cashGap } from "./finance";
import { shipmentRisk } from "./logistics";
import { procurementPlan } from "./procurement";
import { marginTable } from "./quote";
import { budgetPlan } from "./marketing";
import { recentNotices } from "./bus";
import { followUpCandidates } from "./followup";
import { scorecards } from "./goals";
import { BRIEFS } from "./briefs";
import { recentChanges, STAGE_NAME } from "./registry";
import { routeNote, watchNotes, type LiveNote } from "../market/watch";

export interface BriefItem { agent: string; priority: 1 | 2 | 3; text: string; href: string }

const days = (a: string, b: string) => Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86400000);

/** Daily briefing: every agent contributes at most a few lines, sorted by urgency. This is the "avoid cognitive overload" layer. */
export function briefing(s: Store): BriefItem[] {
  const out: BriefItem[] = [];
  for (const n of recentNotices(s, 5)) out.push({ agent: "Agent updates", priority: n.text.startsWith("Hot buyer") ? 2 : 3, text: n.text, href: "/activity" });
  const pend = s.proposals.filter((p) => p.status === "pending").length;
  if (pend) out.push({ agent: "Governance", priority: 1, text: `${pend} agent proposal(s) wait for your approval.`, href: "/" });
  const stale = s.proposals.filter((p) => p.status === "pending" && Date.now() - Date.parse(p.createdAt) > 7 * 86400000).length;
  if (stale) out.push({ agent: "Governance", priority: 2, text: `${stale} of them waited more than 7 days: check the facts still hold. Anything left open after 21 days is closed.`, href: "/" });
  const cand = (s.agentRules ?? []).filter((r) => r.status === "candidate").length;
  const ch = recentChanges(s, new Date().getDay() === 1 ? 7 : 1);
  if (ch.length) out.push({ agent: "Lead registry", priority: 3, text: `${ch.length} lead stage change(s) ${new Date().getDay() === 1 ? "this past week" : "since yesterday"}: ${ch.slice(0, 4).map(({ r, h }) => `${r.name} ${STAGE_NAME[h.from!]} -> ${STAGE_NAME[h.to]}`).join("; ")}${ch.length > 4 ? "; ..." : ""}.`, href: "/registry" });
  for (const c of scorecards(s, BRIEFS).filter((c) => c.status === "off").slice(0, 3)) {
    const off = c.scores.filter((x) => x.status === "off").map((x) => `${x.label} ${x.shown} (target ${x.target})`).join("; ");
    out.push({ agent: c.agent, priority: 3, text: `Off its goal ("${c.goal.goal}"): ${off}.`, href: "/feedback" });
  }
  if (cand) out.push({ agent: "Feedback", priority: 3, text: `${cand} rule(s) learned from your feedback wait for you to confirm or dismiss.`, href: "/feedback" });
  for (const r of receivables(s)) {
    if (r.status === "overdue") out.push({ agent: "Finance", priority: 1, text: `${r.invoice.id} is ${-r.daysToDue} days overdue (USD ${r.invoice.amountUsd.toLocaleString("en-US")}, ${r.order?.buyer}).`, href: "/finance" });
    else if (r.status === "due-soon") out.push({ agent: "Finance", priority: 2, text: `${r.invoice.id} due in ${r.daysToDue} days (USD ${r.invoice.amountUsd.toLocaleString("en-US")}).`, href: "/finance" });
  }
  for (const sh of s.shipments) {
    const o = s.orders.find((x) => x.id === sh.orderId); if (!o) continue;
    const r = shipmentRisk(sh, o, s.today);
    if (r.level !== "low") out.push({ agent: "Logistics", priority: r.level === "high" ? 1 : 2, text: `${sh.id} (${o.buyer}) risk ${r.level}: ${r.reasons[0] ?? ""}`, href: `/orders/${o.id}` });
  }
  for (const o of s.orders) {
    const pr = s.products.find((x) => x.id === o.productId);
    const dl = days(s.today, o.deadline);
    if (o.poStatus === "none" && ["confirmed", "sourcing"].includes(o.status)) {
      let plan;
      try { plan = pr ? procurementPlan(o, pr, s) : null; } catch { plan = null; }
      const tight = plan && !plan.chosen.onTime;
      out.push({ agent: "Procurement", priority: tight || dl < 14 ? 1 : 2, text: `${o.id} (${o.buyer}, ${o.qtyT} t): no purchase order to the supplier yet; ${dl} days to the latest shipment date${tight ? ", and lead time is already tight" : ""}.`, href: `/orders/${o.id}` });
    }
    if (o.poStatus === "sent") out.push({ agent: "Procurement", priority: 2, text: `${o.id}: purchase order sent, supplier has not confirmed yet.`, href: `/orders/${o.id}` });
    if (pr && o.priceUsdT < pr.supplierPriceUsdT * (1 + s.settings.minMarkupPct / 100) - 0.5) out.push({ agent: "Pricing", priority: 1, text: `${o.id} is priced below your minimum markup (${s.settings.minMarkupPct}% over supplier price).`, href: `/orders/${o.id}` });
  }
  // Market watch: only what touches an open inquiry or order, one line per note
  const touched = new Map<string, { note: LiveNote; what: string[]; href: string }>(), touch = (country: string | null | undefined, id: string, href: string) => { const n = routeNote(s, country); if (!n) return; const t = touched.get(n.id) ?? { note: n, what: [], href }; t.what.push(id); touched.set(n.id, t); };
  for (const o of s.orders) if (!["shipped", "closed"].includes(o.status)) touch(o.country, o.id, `/orders/${o.id}`);
  for (const i of s.inquiries) if (i.status === "new") touch(i.parsed.country, i.id, `/inquiries/${i.id}`);
  for (const { note, what, href } of touched.values()) out.push({ agent: "Logistics", priority: note.effect === "hold" ? 1 : 2, text: `${note.title}. It touches ${what.slice(0, 3).join(", ")}${what.length > 3 ? ` and ${what.length - 3} more` : ""}.`, href: what.length > 1 ? "/market" : href });
  const news = watchNotes(s).filter((n) => n.found && !n.off).length; if (news) out.push({ agent: "Logistics", priority: 2, text: `${news} note${news === 1 ? " has" : "s have"} news in Market watch.`, href: "/market" });
  for (const m of (s.sales?.outbox ?? []).slice(-60)) { const l = s.leads.find((x) => x.id === m.leadId); if (!l) continue;
    if (m.answer?.kind === "reply" && l.status === "replied") out.push({ agent: "Lead finder", priority: 1, text: `${l.companyName} answered your letter. Answer them from your mailbox.`, href: `/leads/${l.id}` });
    if (m.status === "unsure" && !m.answer) out.push({ agent: "Lead finder", priority: 1, text: `The letter to ${l.companyName}: the connection broke while sending. KCMAS does not send it twice.`, href: "/leads" }); }
  if (s.sales?.inbox?.error) out.push({ agent: "Lead finder", priority: 2, text: "KCMAS cannot read the mailbox now, so it does not see who answered.", href: "/leads" });
  const hand = handLetters(s).length; if (hand) out.push({ agent: "Lead finder", priority: 2, text: `${hand} approved ${hand === 1 ? "letter waits" : "letters wait"} for you to send. Press I sent it when it is out.`, href: "/leads#send" });
  const hot = s.leads.filter((l) => l.tier === "A" && ["new", "ok"].includes(standOf(s, l))).length;
  if (hot) out.push({ agent: "Lead finder", priority: 2, text: `${hot} tier-A lead(s) not contacted yet.`, href: "/leads" });
  const due = s.leads.filter((l) => l.nextAction && l.nextAction <= s.today && ["contacted"].includes(l.status)).length;
  if (due) out.push({ agent: "Lead finder", priority: 2, text: `${due} lead follow-up(s) due today or overdue.`, href: "/leads" });
  const fu = followUpCandidates(s).length;
  if (fu) out.push({ agent: "Follow-up agent", priority: 2, text: `${fu} buyer(s) went quiet and need a follow-up.`, href: "/followups" });
  const gap = cashGap(s);
  if (gap.totalGapUsd > 0) out.push({ agent: "Finance", priority: 2, text: `Producer payments for open orders exceed down payments received by about USD ${gap.totalGapUsd.toLocaleString("en-US")}.`, href: "/finance" });
  const left = lastsDays(s, "meta"), ad = s.ads?.live?.meta; if (left !== null && left <= 3) out.push({ agent: "Marketing", priority: 1, text: `The money on the Meta ad account lasts about ${left} more ${left === 1 ? "day" : "days"}. Top up if the ads should go on.`, href: "/marketing" });
  if (ad?.account?.problem) out.push({ agent: "Marketing", priority: 1, text: `${ad.account.problem} (Meta Ads).`, href: "/marketing" }); else if (ad?.error && ad.at) out.push({ agent: "Marketing", priority: 2, text: "Meta no longer gives KCMAS the ad results. Marketing says why.", href: "/marketing" });
  const plan = budgetPlan(s.channels.filter((c) => c.spendUsd > 0), 500);
  const best = [...plan].sort((a, b) => b.probBestPct - a.probBestPct)[0];
  const mt = marginTable(s.products).sort((x, y) => y.marginPerContainer - x.marginPerContainer)[0];
  if (mt) out.push({ agent: "Pricing", priority: 3, text: `Highest margin per 40ft container: ${mt.product.name} (USD ${mt.marginPerContainer.toLocaleString("en-US")}, markup ${mt.markupPct}%).`, href: "/products" });
  if (best) out.push({ agent: "Marketing", priority: 3, text: `Best channel so far: ${best.channel} (${best.probBestPct}% chance of being best). Suggested weekly share ${best.suggestedPct}%.`, href: "/marketing" });
  return out.sort((a, b) => a.priority - b.priority);
}
