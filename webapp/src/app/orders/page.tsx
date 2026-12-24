import Link from "next/link";
import { load } from "@/lib/store";
import { dayOf, usd } from "@/lib/format";
import { trackText } from "@/lib/agents/vessel";
import { WatchForm, UntrackButton } from "@/components/Vessel";
import { Empty, Head, Kpi, Steps } from "@/components/ui";
import { STEPS, stepOf } from "@/lib/sales/order-steps";

export const metadata = { title: "Orders" };
export const dynamic = "force-dynamic";

export default function Orders() {
  const s = load(), value = (o: (typeof s.orders)[number]) => o.qtyT * o.priceUsdT, gain = (o: (typeof s.orders)[number]) => { const p = s.products.find((x) => x.id === o.productId); return p ? o.qtyT * (o.priceUsdT - p.supplierPriceUsdT) : 0; };
  const live = s.orders.filter((o) => o.status !== "closed"), done = s.orders.filter((o) => o.status === "closed"), left = (d: string) => Math.round((Date.parse(d) - Date.parse(s.today)) / 86400000), watch = Object.values(s.vessels ?? {}).filter((v) => v.watch);
  const card = (o: (typeof s.orders)[number]) => { const p = s.products.find((x) => x.id === o.productId), n = left(o.deadline), now = stepOf(s, o); return (
    <article className="card" key={o.id}>
      <div className="row" style={{ marginTop: 0, justifyContent: "space-between" }}><div><Link href={`/orders/${o.id}`} style={{ fontWeight: 660, fontSize: 17 }}>{o.buyer}</Link><div className="mute">{o.id}, {p?.name}, {o.qtyT} t, {o.incoterm} {o.destination}</div></div><div style={{ textAlign: "end" }}><b>{usd(value(o))}</b><div className="mute">you earn {usd(gain(o))}</div></div></div>
      <Steps all={STEPS} now={now} />
      {now < 5 && <p className={n < 14 ? "warn" : "mute"} style={{ margin: "14px 0 0" }}>{n < 0 ? `Latest shipment date passed ${-n} days ago` : `Must sail by ${dayOf(o.deadline)}, ${n} days left`}{o.poStatus === "none" ? ". The supplier has no purchase order yet." : o.poStatus === "sent" ? ". The supplier has not confirmed yet." : "."}</p>}
    </article>); };
  return (
    <div>
      <Head title="Orders">Where every container is, and what has to happen next.</Head>
      {live.length > 0 && <div className="kpis"><Kpi n={live.length}>orders under way</Kpi><Kpi n={usd(live.reduce((a, o) => a + value(o), 0))}>worth</Kpi><Kpi n={usd(live.reduce((a, o) => a + gain(o), 0))}>your margin</Kpi><Kpi n={live.filter((o) => o.poStatus === "none").length} hot={live.some((o) => o.poStatus === "none")}>without a purchase order</Kpi></div>}
      {live.length ? live.sort((a, b) => a.deadline.localeCompare(b.deadline)).map(card) : <Empty title="No orders under way">When a buyer agrees, open the inquiry and press &ldquo;Buyer agreed&rdquo;.</Empty>}
      {done.length > 0 && <details className="more"><summary>Finished orders ({done.length})</summary>{done.map(card)}</details>}
      <details className="more card"><summary>Follow any ship, also without an order</summary>
        <p className="mute" style={{ marginTop: 8 }}>Type its name, MMSI (9 digits) or IMO (7 digits), with &ldquo;to&rdquo; and the port if you know it, or paste a B/L. You get its position and a rough arrival; finding a ship by name can take a few minutes. Ships of your orders are followed on the order&apos;s own page.</p>
        <WatchForm />
        {watch.map((v) => <div key={v.shipmentId} style={{ marginTop: 10 }}><pre>{trackText(s, v)}</pre><UntrackButton id={v.mmsi ?? v.imo ?? v.vessel} /></div>)}
      </details>
    </div>
  );
}
