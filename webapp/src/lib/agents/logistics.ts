import type { Order, Shipment } from "../types";
import { checklist } from "./docs";
import { rollOverDecision, ROLL_COSTS } from "./decision";
import type { FreightEstimate } from "./freight";

export interface ShipmentRisk { level: "low" | "medium" | "high"; reasons: string[]; daysToClosing: number; missingDocs: string[]; decision: { pRoll: number; chosen: string; rows: { action: string; eu: number }[]; freight: string; stableAcrossRange: boolean | null } }
/** Roll-over probability by risk level (assumed from the Project 1 risk model's calibration: low ~5%, medium ~20%, high ~50%). */
export const P_ROLL = { low: 0.05, medium: 0.2, high: 0.5 } as const;

const days = (a: string, b: string) => Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86400000);

export function shipmentRisk(sh: Shipment, o: Order, today: string, freight: FreightEstimate | null = null): ShipmentRisk {
  const reasons: string[] = [];
  const toClose = days(today, sh.closing);
  const need = checklist(o).map((d) => d.name);
  const missing = need.filter((n) => !sh.docsDone.some((d) => n.toLowerCase().includes(d.toLowerCase().split(" ")[0])));
  let level: ShipmentRisk["level"] = "low";
  if (o.readyDate) {
    const buffer = days(o.readyDate, sh.closing) - 2;      // 2 days truck + gate-in
    if (buffer < 1) { level = "high"; reasons.push(`Cargo ready ${o.readyDate}, closing ${sh.closing}: less than 1 day of slack after trucking. Roll-over risk is high.`); }
    else if (buffer < 3) { level = "medium"; reasons.push(`Only ${buffer} days of slack between ready date and closing.`); }
  } else if (!["ready", "shipped", "closed"].includes(o.status)) {
    reasons.push("Cargo has no ready date yet: run the Production/Sourcing agent.");
    if (toClose < 10) level = "high"; else level = "medium";
  }
  if (toClose <= 3 && missing.length > 3) { level = "high"; reasons.push(`Closing in ${toClose} days with ${missing.length} documents not confirmed.`); }
  else if (toClose <= 7 && missing.length > 3 && level === "low") { level = "medium"; reasons.push(`${missing.length} documents still open with ${toClose} days to closing.`); }
  const containers = Math.max(1, Math.ceil(o.qtyT / (o.container === "40ft" ? 27 : 17)));
  // Cost of moving to an earlier vessel follows the CURRENT freight rate (retrieved from the dated quotes), not a fixed number.
  const costsAt = (rate: number) => ({ ...ROLL_COSTS, switchFee: Math.round(rate * 0.25 + 100) });
  const c = freight ? costsAt(freight.usd) : ROLL_COSTS;
  const d = rollOverDecision(P_ROLL[level], containers, c);          // expected utility over roll / no roll: which action costs least on average?
  const stable = freight ? rollOverDecision(P_ROLL[level], containers, costsAt(freight.low)).chosen === rollOverDecision(P_ROLL[level], containers, costsAt(freight.high)).chosen : null;
  const fr = freight ? `freight ${freight.lane} ${freight.container}: ~$${freight.usd} (${freight.low}-${freight.high}). ${freight.note}` : "no freight quotes stored for this lane: using a fixed assumption. Add forwarder quotes on the Freight page.";
  return { level, reasons, daysToClosing: toClose, missingDocs: missing, decision: { pRoll: P_ROLL[level], chosen: d.chosen, rows: d.rows.map((r) => ({ action: r.action, eu: r.eu })), freight: fr, stableAcrossRange: stable } };
}

export interface FreightQuote { carrier: string; usdPerContainer: number; transitDays: number; etd: string; closing: string; reliabilityPct?: number }
export function compareFreight(quotes: FreightQuote[], containers: number, readyDate: string) {
  return quotes.map((q) => {
    const slack = days(readyDate, q.closing) - 2;
    const rollRisk = slack < 1 ? "high" : slack < 3 ? "medium" : "low";
    return { ...q, total: q.usdPerContainer * containers, slackDays: slack, rollRisk };
  }).sort((a, b) => (a.rollRisk === "high" ? 1 : 0) - (b.rollRisk === "high" ? 1 : 0) || a.total - b.total);
}
