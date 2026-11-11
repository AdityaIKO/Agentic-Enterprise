import { load } from "@/lib/store";
import { estimateFreight, LANES, STALE_AFTER_DAYS, HALF_LIFE_DAYS } from "@/lib/agents/freight";
import { FreightForm } from "@/components/Forms2";

export const dynamic = "force-dynamic";

export default function Freight() {
  const s = load(); const today = new Date().toISOString().slice(0, 10); const rates = s.freightRates ?? [];
  const lanes = LANES.flatMap((l) => (["20ft", "40ft"] as const).map((c) => estimateFreight(s, l, c, today))).filter((e): e is NonNullable<typeof e> => e !== null);
  return (
    <div>
      <h2>Freight rates</h2>
      <p className="lead">Freight moves week to week, so costs are not fixed numbers. Each forwarder quote is stored with its date. Estimates weight recent quotes more (half-life {HALF_LIFE_DAYS} days) and warn when the newest is older than {STALE_AFTER_DAYS} days. The Logistics agent uses these when it compares keeping a booking, warning the buyer, or moving to an earlier vessel.</p>
      <FreightForm />
      <h3>Current estimates</h3>
      <table><thead><tr><th>Lane</th><th>Container</th><th>Estimate</th><th>Range</th><th>Quotes</th><th>Newest</th><th></th></tr></thead><tbody>
        {lanes.map((e) => <tr key={e.lane + e.container}><td>{e.lane}</td><td>{e.container}</td><td><b>${e.usd}</b></td><td>${e.low}-${e.high}</td><td>{e.n}</td><td>{e.newestAgeDays} d</td><td className={e.stale ? "warn" : "mute"}>{e.stale ? "stale: ask for a new quote" : "fresh"}</td></tr>)}
        {!lanes.length && <tr><td className="mute" colSpan={7}>No quotes yet. Paste one above; until then the Logistics agent uses a fixed assumption and says so.</td></tr>}
      </tbody></table>
      <h3>Quote history ({rates.length})</h3>
      <table><tbody>{[...rates].reverse().slice(0, 30).map((r) => <tr key={r.id}><td>{r.quotedOn}</td><td>{r.lane}</td><td>{r.container}</td><td>${r.usd}</td><td className="mute">{r.carrier ?? ""} {r.validTo ? `valid to ${r.validTo}` : ""} · {r.source}</td></tr>)}</tbody></table>
    </div>
  );
}
