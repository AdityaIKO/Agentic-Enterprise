/** Each agent's goal, how it is measured, and what wins when goals pull apart.
 *  The goal goes into the agent's brief, so every model call knows what it is working toward. The measures are computed from the app's own
 *  data only; with too little data a measure says so instead of showing a number. Goals guide how an agent proposes: the owner still decides. */
import fs from "node:fs";
import path from "node:path";
import type { Store } from "../types";
import { floorFob } from "./quote";
import { shipmentRisk } from "./logistics";
import { GOALS, type Goal } from "./goal-defs";
import { campaignResults } from "./ads";
import { trackHealth } from "./vessel-health";
export { GOALS, type Goal };

export interface Score { id: string; label: string; value: number | null; shown: string; n: number; target: string; status: "ok" | "watch" | "off" | "no_data"; note?: string }

const DAY = 86400000, MIN = 5;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const rate = (id: string, label: string, hit: number, n: number, target: number, note?: string, min = MIN): Score =>
  n < min ? { id, label, value: null, shown: `not enough data yet (${n} of ${min})`, n, target: `${pct(target)} or more`, status: "no_data", note }
    : { id, label, value: hit / n, shown: `${pct(hit / n)} (${hit} of ${n})`, n, target: `${pct(target)} or more`, status: hit / n >= target ? "ok" : hit / n >= target * 0.75 ? "watch" : "off", note };
const count = (id: string, label: string, v: number, n: number, max: number, unit = "", note?: string): Score =>
  ({ id, label, value: v, shown: `${v}${unit}`, n, target: max === 0 ? "0" : `${max}${unit} or fewer`, status: v <= max ? "ok" : v <= max * 1.5 && max > 0 ? "watch" : "off", note });
const within = (a: string, b: string, days: number) => Date.parse(b) > Date.parse(a) && Date.parse(b) - Date.parse(a) <= days * DAY;

function evalSummary(): { t: string; n: number; mode: string; product: number; container: number; kind: number; interest: number | null } | null {
  try { return JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", "eval", "summary.json"), "utf8")); } catch { return null; }
}

/** One measure, computed from the store. */
export function measure(s: Store, id: string, agentNames: string[], now = Date.now()): Score {
  const buyers = Object.values(s.buyers ?? {}), today = new Date(now).toISOString().slice(0, 10);
  switch (id) {
    case "approval": {
      const d = s.proposals.filter((p) => agentNames.some((n) => p.agent === n || p.agent.startsWith(n)) && p.status !== "pending" && !String(p.reason?.text ?? "").startsWith("No decision in"));
      return rate(id, "Proposals you approved", d.filter((p) => p.status === "approved").length, d.length, 0.7, "Approved, including your edited versions, out of all you decided on.");
    }
    case "rfq_complete": {
      const q = s.inquiries.filter((i) => i.parsed); return rate(id, "Inquiries with product and quantity read", q.filter((i) => i.parsed.productId && i.parsed.qtyT).length, q.length, 0.7);
    }
    case "eval_reading": {
      const e = evalSummary(); if (!e) return { id, label: "Reading accuracy on your labelled leads", value: null, shown: "not run yet: npm run eval:leads", n: 0, target: "90% or more", status: "no_data" };
      const v = (e.product + e.container + e.kind) / 3;
      return { id, label: "Reading accuracy on your labelled leads", value: v, shown: `${pct(v)} (product ${pct(e.product)}, container ${pct(e.container)}, kind ${pct(e.kind)}; ${e.mode}, ${e.n} leads, ${e.t.slice(0, 10)})`, n: e.n, target: "90% or more", status: v >= 0.9 ? "ok" : v >= 0.75 ? "watch" : "off" };
    }
    case "clarify_needed": {
      const q = s.inquiries.filter((i) => i.source?.channel && /whatsapp|lead|telegram/i.test(i.source.channel));
      return rate(id, "Buyer messages understood without asking back", q.filter((i) => !i.clarify?.needed || i.clarify.fixedBy).length, q.length, 0.6, "A message the buyer later clarified counts as understood.");
    }
    case "buyer_replies": {
      let n = 0, hit = 0;
      for (const b of buyers) { const t = b.thread ?? []; t.forEach((m, i) => { if (m.from !== "owner" || now - Date.parse(m.t) < 7 * DAY) return; n++; if (t.slice(i + 1).some((x) => x.from === "buyer" && within(m.t, x.t, 7))) hit++; }); }
      return rate(id, "Our messages the buyer answered within 7 days", hit, n, 0.5);
    }
    case "past_first_contact": {
      const r = buyers.filter((b) => (b.thread ?? []).some((m) => m.from === "owner"));
      return rate(id, "Buyers we answered who moved past first contact", r.filter((b) => ["quoted", "negotiating", "sample", "ready", "won"].includes(b.deal?.stage ?? "") || ["quoted", "won", "repeat"].includes(b.stage)).length, r.length, 0.4);
    }
    case "sent_as_is": case "words_kept": {
      const f = (s.feedback ?? []).filter((x) => x.agent === "Reply assistant" && (x.kind === "sent_as_is" || x.kind === "sent_diff"));
      if (id === "sent_as_is") return rate(id, "Suggestions you sent as they were", f.filter((x) => x.kind === "sent_as_is").length, f.length, 0.5);
      const d = f.filter((x) => x.kind === "sent_diff" && (x.similarity ?? 0) >= 0.3);
      if (d.length < MIN) return { id, label: "Words kept when you changed a suggestion", value: null, shown: `not enough data yet (${d.length} of ${MIN})`, n: d.length, target: "80% or more", status: "no_data" };
      const v = d.reduce((a, x) => a + (x.similarity ?? 0), 0) / d.length;
      return { id, label: "Words kept when you changed a suggestion", value: v, shown: pct(v), n: d.length, target: "80% or more", status: v >= 0.8 ? "ok" : v >= 0.6 ? "watch" : "off" };
    }
    case "followup_replies": {
      let n = 0, hit = 0;
      for (const b of buyers) for (const f of b.followups ?? []) { if (f.decision !== "approved" || now - Date.parse(f.t) < 7 * DAY) continue; n++; if ((b.thread ?? []).some((m) => m.from === "buyer" && within(f.t, m.t, 7))) hit++; }
      return rate(id, "Approved follow-ups the buyer answered within 7 days", hit, n, 0.3);
    }
    case "quote_to_order": {
      const q = s.inquiries.filter((i) => i.status !== "new"); return rate(id, "Quoted inquiries that became orders", q.filter((i) => i.status === "won").length, q.length, 0.2);
    }
    case "avg_discount": {
      const o = s.orders.map((x) => ({ x, p: s.products.find((p) => p.id === x.productId) })).filter((r) => r.p && r.x.incoterm === "FOB");
      if (o.length < 3) return { id, label: "Average discount from list price (FOB orders)", value: null, shown: `not enough data yet (${o.length} of 3)`, n: o.length, target: "3% or less", status: "no_data" };
      const v = o.reduce((a, r) => a + Math.max(0, 1 - r.x.priceUsdT / r.p!.listPriceUsdT), 0) / o.length;
      return { id, label: "Average discount from list price (FOB orders)", value: v, shown: `${(v * 100).toFixed(1)}%`, n: o.length, target: "3% or less", status: v <= 0.03 ? "ok" : v <= 0.05 ? "watch" : "off" };
    }
    case "floor_breaches": {
      const o = s.orders.filter((x) => x.incoterm === "FOB"); let v = 0;
      for (const x of o) { const p = s.products.find((p) => p.id === x.productId); if (p && x.priceUsdT < floorFob(p, s.settings, p.listPriceUsdT)) v++; }
      return count(id, "FOB orders priced under the floor", v, o.length, 0);
    }
    case "ready_on_time": {
      const o = s.orders.filter((x) => x.readyDate); return rate(id, "Orders ready by their deadline", o.filter((x) => x.readyDate! <= x.deadline).length, o.length, 0.9, undefined, 3);
    }
    case "po_confirmed": {
      const o = s.orders.filter((x) => x.poStatus !== "none"); return rate(id, "Purchase orders the supplier confirmed", o.filter((x) => x.poStatus === "confirmed").length, o.length, 0.8, undefined, 3);
    }
    case "missed_closings": {
      const sh = s.shipments.filter((x) => x.closing < today);
      return count(id, "Shipments past closing without gate-in", sh.filter((x) => x.status === "booked" || x.status === "docs").length, sh.length, 0);
    }
    case "high_risk_now": {
      let v = 0; for (const x of s.shipments) { const o = s.orders.find((o) => o.id === x.orderId); if (o && x.status !== "sailed" && x.status !== "arrived" && shipmentRisk(x, o, today).level === "high") v++; }
      return count(id, "Open shipments at high roll-over risk", v, s.shipments.length, 0, "", "Each one should already have a proposal on Today.");
    }
    case "overdue": {
      const o = s.invoices.filter((i) => !i.paid && i.due < today);
      return count(id, "Unpaid invoices past due", o.length, s.invoices.length, 0, "", o.length ? `Oldest is ${Math.round((now - Math.min(...o.map((i) => Date.parse(i.due)))) / DAY)} days late.` : undefined);
    }
    case "paid_after_reminder": {
      const r = s.proposals.filter((p) => p.action.type === "send_reminder" && p.status === "approved");
      const ids = [...new Set(r.map((p) => (p.action.data as { invoiceId?: string })?.invoiceId).filter(Boolean))] as string[];
      return rate(id, "Reminded invoices now paid", ids.filter((i) => s.invoices.find((x) => x.id === i)?.paid).length, ids.length, 0.7, undefined, 3);
    }
    case "tier_a": { const l = s.leads.filter((x) => x.status !== "skip"); return rate(id, "Leads in tier A", l.filter((x) => x.tier === "A").length, l.length, 0.25); }
    case "prospects_kept": { const r = (s.sales?.prospecting?.runs ?? []).filter((x) => now - Date.parse(x.t) <= 30 * DAY); return rate(id, "Companies found that passed the checks (30 days)", r.reduce((a, x) => a + x.kept.length, 0), r.reduce((a, x) => a + x.found, 0), 0.4); }
    case "prospects_confirmed": { const l = s.leads.filter((x) => x.prospect && x.prospect.seen !== "not reachable"); return rate(id, "New companies whose own pages confirm the claim", l.filter((x) => x.prospect!.seen === "confirmed").length, l.length, 0.7); }
    case "lead_progress": {
      const c = s.leads.filter((x) => x.outreach.length); return rate(id, "Contacted leads that replied or asked for a quote", c.filter((x) => ["replied", "rfq", "won"].includes(x.status)).length, c.length, 0.1);
    }
    case "content_first_time": {
      const d = (s.contentDays ?? []).filter((x) => ["approved", "done", "changes"].includes(x.status) || x.feedback.length);
      return rate(id, "Content days approved without changes", d.filter((x) => !x.feedback.length && x.status !== "changes").length, d.length, 0.6);
    }
    case "rfq_per_100": {
      if (s.ads?.rows.length) {                              // imported ad results: cost per qualified lead across campaigns
        const c = campaignResults(s), sp = c.reduce((a, x) => a + x.spend, 0), q = c.reduce((a, x) => a + x.specsKnown, 0), conv = c.reduce((a, x) => a + x.results, 0);
        if (q < MIN) return { id, label: "Qualified leads per IDR 1 million of ads", value: null, shown: `not enough data yet (${q} of ${MIN} qualified leads; ${conv} conversations so far)`, n: q, target: "rising month on month", status: "no_data" };
        return { id, label: "Qualified leads per IDR 1 million of ads", value: (1e6 * q) / sp, shown: ((1e6 * q) / sp).toFixed(1), n: q, target: "rising month on month", status: "ok", note: "Compare campaigns on the Marketing page." };
      }
      const sp = s.channels.reduce((a, c) => a + c.spendUsd, 0), q = s.channels.reduce((a, c) => a + c.qualifiedRfqs, 0);
      if (sp <= 0) return { id, label: "Qualified inquiries per USD 100 of ads", value: null, shown: "no spend recorded yet", n: 0, target: "rising week on week", status: "no_data" };
      return { id, label: "Qualified inquiries per USD 100 of ads", value: (100 * q) / sp, shown: ((100 * q) / sp).toFixed(2), n: q, target: "rising week on week", status: "ok", note: "The trend matters more than the level; compare with last week on the Marketing page." };
    }
    case "unlinked_records": {
      const n = s.inquiries.length + s.orders.length, v = s.inquiries.filter((i) => !i.leadId).length + s.orders.filter((o) => !o.leadId).length;
      return count(id, "Inquiries and orders not linked to a lead", v, n, 0, "", v ? "Listed on the Lead registry page to link by hand." : undefined);
    }
    case "open_duplicates": { const d = s.proposals.filter((p) => p.action.type === "lead_merge" && p.status === "pending").length; return count(id, "Possible duplicate leads waiting for you", d, d, 0); }
    case "stage_corrections": {
      const h = Object.values(s.leadRecords ?? {}).flatMap((r) => r.history.filter((x) => x.from && now - Date.parse(x.t) <= 90 * DAY));
      const fixed = h.filter((x) => x.by.startsWith("owner") && x.reason.startsWith("set by you")).length;
      if (h.length < MIN) return { id, label: "Stage changes you had to correct by hand", value: null, shown: `not enough data yet (${h.length} of ${MIN})`, n: h.length, target: "10% or less", status: "no_data" };
      const v = fixed / h.length;
      return { id, label: "Stage changes you had to correct by hand", value: v, shown: `${pct(v)} (${fixed} of ${h.length})`, n: h.length, target: "10% or less", status: v <= 0.1 ? "ok" : v <= 0.2 ? "watch" : "off" };
    }
    case "profiles_read": return rate(id, "Buyers with an interest level set", buyers.filter((b) => b.interest).length, buyers.length, 0.9);
    case "fresh_lanes": {
      const lanes = new Map<string, string>(); for (const r of s.freightRates ?? []) { const k = `${r.lane}|${r.container}`; if (!lanes.has(k) || r.quotedOn > lanes.get(k)!) lanes.set(k, r.quotedOn); }
      return rate(id, "Lanes with a quote from the last 30 days", [...lanes.values()].filter((t) => now - Date.parse(t) <= 30 * DAY).length, lanes.size, 0.8, undefined, 1);
    }
    case "bl_checked": {
      const sh = s.shipments.filter((x) => x.status === "sailed" || x.status === "arrived");
      return rate(id, "Sailed shipments whose B/L was checked first", sh.filter((x) => s.blChecks?.[x.id]).length, sh.length, 0.9, undefined, 1);
    }
    case "sailed_tracked": {
      const sh = s.shipments.filter((x) => x.status === "sailed");
      return rate(id, "Shipments at sea with a vessel linked", sh.filter((x) => s.vessels?.[x.id]?.mmsi).length, sh.length, 0.9, "Link it with /track once the B/L is out.", 1);
    }
    case "signal_fresh": {
      const h = trackHealth(s, now);
      return rate(id, "Tracked vessels seen on AIS in the last 24 h", h.fresh, h.live, 0.6, "Below target is normal in the open ocean; it should recover near the coast.", 1);
    }
    case "open_critical": { const f = (s.reliability?.findings ?? []).filter((x) => x.level === "critical"); return count(id, "Open critical findings", f.length, f.length, 0); }
    case "repairs_worked": {
      const a = s.audit.filter((x) => x.event === "reliability.fixed" || x.event === "reliability.fix_failed");
      return rate(id, "Approved repairs that worked when checked", a.filter((x) => x.event === "reliability.fixed").length, a.length, 0.9, undefined, 1);
    }
  }
  return { id, label: id, value: null, shown: "unknown measure", n: 0, target: "", status: "no_data" };
}

export interface Scorecard { id: string; agent: string; goal: Goal; scores: Score[]; status: Score["status"] }
const WORST: Score["status"][] = ["off", "watch", "ok", "no_data"];
export function scorecards(s: Store, briefs: { id: string; names: string[] }[], now = Date.now()): Scorecard[] {
  return briefs.filter((b) => GOALS[b.id]).map((b) => {
    const scores = GOALS[b.id].measures.map((m) => measure(s, m, b.names, now));
    const status = WORST.find((w) => scores.some((x) => x.status === w)) ?? "no_data";
    return { id: b.id, agent: b.names[0], goal: GOALS[b.id], scores, status };
  });
}
