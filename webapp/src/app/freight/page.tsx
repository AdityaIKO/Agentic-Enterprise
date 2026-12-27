import { load } from "@/lib/store";
import { estimateFreight, LANES, STALE_AFTER_DAYS, HALF_LIFE_DAYS } from "@/lib/agents/freight";
import { FreightForm } from "@/components/Forms2";
import { Table } from "@/components/Table";
import { Empty, Head, Sec } from "@/components/ui";
import { dayOf } from "@/lib/format";

export const metadata = { title: "Freight" };
export const dynamic = "force-dynamic";

export default function Freight() {
  const s = load(), today = new Date().toISOString().slice(0, 10), rates = s.freightRates ?? [], n = (x: number) => x.toLocaleString("en-US");
  const lanes = LANES.flatMap((l) => (["20ft", "40ft"] as const).map((c) => estimateFreight(s, l, c, today))).filter((e): e is NonNullable<typeof e> => e !== null);
  return (
    <div>
      <Head title="Freight" how={<p>Freight changes every week, so a cost is an estimate from the quotes you paste. Newer quotes count more (half as much after {HALF_LIFE_DAYS} days), and you are warned when the newest is older than {STALE_AFTER_DAYS} days. Ask for prices for UN 1361, class 4.2: all charcoal ships as dangerous goods, and a price for general cargo is too low. The same numbers are used to compare keeping a booking with moving to an earlier vessel.</p>}>Paste what the forwarder sends. You get a fair estimate per route.</Head>
      <FreightForm />
      <Sec title="What a container costs now" />
      {lanes.length ? <Table find="routes"><table><thead><tr><th>To</th><th>Container</th><th className="num">Estimate</th><th className="num">From</th><th className="num">Up to</th><th className="num">Quotes</th><th>Newest</th></tr></thead><tbody>{lanes.map((e) => <tr key={e.lane + e.container}><td>{e.lane}</td><td>{e.container}</td><td className="num"><b>USD {n(e.usd)}</b></td><td className="num">{n(e.low)}</td><td className="num">{n(e.high)}</td><td className="num">{e.n}</td><td data-v={e.newestAgeDays}>{e.stale ? <span className="tag medium">{e.newestAgeDays} days old, ask again</span> : <span className="tag ok">{e.newestAgeDays ? `${e.newestAgeDays} days old` : "today"}</span>}</td></tr>)}</tbody></table></Table> : <Empty title="No quotes yet">Until you paste one, shipping decisions use a fixed assumption and say so.</Empty>}
      {rates.length > 0 && <details className="more"><summary>All quotes ({rates.length})</summary><Table><table><thead><tr><th>Date</th><th>To</th><th>Container</th><th className="num">Price</th><th>From</th></tr></thead><tbody>{[...rates].reverse().slice(0, 60).map((r) => <tr key={r.id}><td data-v={r.quotedOn}>{dayOf(r.quotedOn)}</td><td>{r.lane}</td><td>{r.container}</td><td className="num">USD {n(r.usd)}</td><td className="mute">{[r.carrier, r.validTo ? `valid to ${dayOf(r.validTo)}` : "", r.source].filter(Boolean).join(", ")}</td></tr>)}</tbody></table></Table></details>}
    </div>
  );
}
