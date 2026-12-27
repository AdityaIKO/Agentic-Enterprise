import Link from "next/link";
import { notFound } from "next/navigation";
import { load } from "@/lib/store";
import { procurementPlan } from "@/lib/agents/procurement";
import { checklist, isDone, HS, invoiceDraft, packingListDraft } from "@/lib/agents/docs";
import { shipmentRisk } from "@/lib/agents/logistics";
import { estimateFreight } from "@/lib/agents/freight";
import { ActionButton, ProposalCard } from "@/components/Actions";
import { dayOf, usd, when } from "@/lib/format";
import { trackText } from "@/lib/agents/vessel";
import { MARK } from "@/lib/agents/blcheck";
import { TrackForm, BlForm } from "@/components/Vessel";
import { BookingForm } from "@/components/Sales";
import { Table } from "@/components/Table";
import { Head, Sec, Steps } from "@/components/ui";
import { WatchBox } from "@/components/Watch";
import { STEPS, stepOf } from "@/lib/sales/order-steps";

export const dynamic = "force-dynamic";
export const generateMetadata = async ({ params }: { params: Promise<{ id: string }> }) => ({ title: `Order ${(await params).id}` });

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, s = load(), o = s.orders.find((x) => x.id === id), prod = o && s.products.find((x) => x.id === o.productId);
  if (!o || !prod) notFound();
  const days = Math.round((new Date(o.deadline).getTime() - new Date(s.today).getTime()) / 86400000);
  let plan: ReturnType<typeof procurementPlan> | null = null, planErr = "";
  try { plan = procurementPlan(o, prod, s); } catch (e) { planErr = (e as Error).message; }
  const docs = checklist(o), sh = s.shipments.find((x) => x.orderId === o.id), risk = sh ? shipmentRisk(sh, o, s.today, estimateFreight(s, o.destination, o.container, s.today, undefined, o.country)) : null;
  const inv = s.invoices.filter((i) => i.orderId === o.id), vt = sh ? s.vessels?.[sh.id] : undefined, bl = sh ? s.blChecks?.[sh.id] : undefined;
  const props = s.proposals.filter((p) => p.status === "pending" && ((p.action.data as any)?.orderId === o.id)), sup = s.suppliers.find((x) => x.id === o.supplierId), margin = o.priceUsdT - prod.supplierPriceUsdT;
  const has = (name: string) => isDone(name, sh?.docsDone ?? []);
  return (
    <div>
      <Head title={o.buyer}>{o.id}. {prod.name}, {o.qtyT} t in {o.container}, {o.incoterm} {o.destination}, {o.country}.</Head>
      <div className="card"><Steps all={STEPS} now={stepOf(s, o)} />
        <dl className="kv" style={{ marginTop: 20 }}><div><dt>Worth</dt><dd>{usd(o.qtyT * o.priceUsdT)} <span className="mute">at {o.priceUsdT} a ton</span></dd></div><div><dt>You earn</dt><dd>{usd(o.qtyT * margin)} <span className="mute">{((100 * margin) / prod.supplierPriceUsdT).toFixed(1)}%</span></dd></div><div><dt>Must sail by</dt><dd className={days < 14 ? "warn" : ""}>{dayOf(o.deadline)} <span className="mute">{days} days</span></dd></div><div><dt>Cargo ready</dt><dd>{o.readyDate ? dayOf(o.readyDate) : "not known yet"}</dd></div></dl></div>
      {props.map((x) => <ProposalCard key={x.id} p={x} />)}
      <WatchBox s={s} country={o.country} category={o.category} />

      <Sec title="Supplier and purchase order" />
      {planErr && <p className="bad">{planErr}</p>}
      {plan && <div className="card">
        <dl className="kv"><div><dt>Supplier</dt><dd>{sup?.name ?? plan.chosen.supplier.name}{plan.usedBackup ? " (backup recommended)" : ""}</dd></div><div><dt>Purchase order</dt><dd>{o.poStatus === "none" ? "not sent" : o.poStatus}</dd></div><div><dt>Ready about</dt><dd>{dayOf(plan.chosen.readyDate)} <span className="mute">{plan.chosen.leadDays} days</span></dd></div><div><dt>Costs you</dt><dd>{usd(plan.supplierCostUsd)}</dd></div><div><dt>Free this month</dt><dd>{plan.chosen.freeT} of {plan.chosen.supplier.capacityTPerMonth} t</dd></div></dl>
        {plan.risks.length ? <ul className="tight" style={{ marginTop: 14 }}>{plan.risks.map((r, i) => <li key={i} className="warn">{r}</li>)}</ul> : <p className="ok" style={{ marginTop: 14 }}>No supply risk found.</p>}
        <div className="row">{o.poStatus === "none" && <ActionButton url={`/api/orders/${o.id}/po`} label="Prepare the purchase order" kind="go" done="The purchase order is on Today for your approval" />}{o.poStatus === "sent" && <ActionButton url={`/api/orders/${o.id}/po-confirm`} label="The supplier confirmed" kind="go" done="Confirmed, the ready date is set" />}</div>
        <details className="more"><summary>Read the purchase order</summary><pre>{plan.poText}</pre></details></div>}

      <Sec title="Vessel booking" />
      <div className="card">
        {sh && risk ? <>
          <p>{sh.carrier}, {sh.vessel}. Closing {dayOf(sh.closing)} ({risk.daysToClosing} days), leaves {dayOf(sh.etd)}, arrives {dayOf(sh.eta)}. <span className={`tag ${risk.level}`}>{risk.level === "low" ? "on time" : `${risk.level} risk of missing it`}</span></p>
          {risk.reasons.length > 0 && <ul className="tight">{risk.reasons.map((r, i) => <li key={i} className="warn">{r}</li>)}</ul>}
          <details className="more"><summary>What to do about the risk</summary><p className="mute">Chance to be rolled to the next vessel: {Math.round(risk.decision.pRoll * 100)}%. Expected cost: {risk.decision.rows.map((r) => `${r.action} $${Math.abs(r.eu)}`).join(", ")}. The cheapest is <b>{risk.decision.chosen}</b>{risk.decision.stableAcrossRange === false && ", but that changes within the freight range: ask for a fresh quote"}. {risk.decision.freight}</p></details>
        </> : <p className="mute">No booking yet. Book a vessel that closes at least 3 days after the cargo is ready, and enter it here.</p>}
        <BookingForm orderId={o.id} sh={sh ? { carrier: sh.carrier, vessel: sh.vessel, closing: sh.closing, etd: sh.etd, eta: sh.eta, status: sh.status } : undefined} docs={docs.map((d) => ({ name: d.name, done: has(d.name) }))} />
      </div>

      <Sec title="Documents"><span className="tag">{docs.filter((d) => has(d.name)).length} of {docs.length} done</span></Sec>
      <Table sort={false}><table><thead><tr><th>Document</th><th>From</th><th>Why</th><th>Done</th></tr></thead><tbody>{docs.map((d) => <tr key={d.name}><td>{d.name}</td><td>{d.owner}</td><td className="mute">{d.why}</td><td>{has(d.name) ? <span className="tag ok">done</span> : <span className="mute" style={{ whiteSpace: "nowrap" }}>not yet</span>}</td></tr>)}</tbody></table></Table>
      <p className="mute">HS code to confirm with your customs broker: <b>{HS[o.category].code}</b> ({HS[o.category].text}).</p>
      <details className="more"><summary>Invoice and packing list drafts</summary><div className="grid2"><pre>{invoiceDraft(o, prod)}</pre><pre>{packingListDraft(o, prod, s.settings.bagKg)}</pre></div></details>

      {sh && <>
        <Sec title="Check the B/L draft" />
        <div className="card">{bl ? <><p>Checked {when(bl.at)}{bl.fields.blNo ? `, B/L ${bl.fields.blNo}` : ""}. <span className={"tag " + (bl.accept ? "ok" : "high")}>{bl.accept ? "matches the order" : "needs corrections"}</span>{sh.blNo ? ` Accepted as ${sh.blNo}.` : ""}</p>
          <table><tbody>{bl.findings.map((x, i) => <tr key={i}><td>{x.rule}</td><td className={x.level === "ok" ? "ok" : x.level === "warn" ? "warn" : "bad"}>{MARK[x.level]}</td><td className="mute">{x.text}</td></tr>)}</tbody></table></> : <p className="mute">Paste the forwarder&apos;s draft before the B/L is issued. A wrong consignee, port, weight or HS code is cheap to fix now and expensive at the destination.</p>}<BlForm orderId={o.id} /></div>
        <Sec title="Where the ship is" />
        <div className="card">{vt ? <pre style={{ marginTop: 0 }}>{trackText(s, vt)}</pre> : <p className="mute">When the B/L is out, enter the ship&apos;s name, MMSI or IMO and the B/L number. Positions then come in by themselves{process.env.AISSTREAM_API_KEY ? "" : " (they start when AISSTREAM_API_KEY is set in webapp/.env)"}.</p>}<TrackForm orderId={o.id} current={vt ? `${vt.vessel} ${vt.mmsi ?? vt.imo ?? ""}${vt.bl ? ` ${vt.bl}` : ""}` : sh.vessel} /></div>
      </>}

      <Sec title="Invoices" href="/finance" link="All invoices" />
      {inv.length ? <Table sort={false}><table><thead><tr><th>Invoice</th><th className="num">Amount</th><th>Due</th><th>Paid</th><th></th></tr></thead><tbody>{inv.map((i) => <tr key={i.id}><td>{i.kind === "DP" ? "Down payment" : i.kind}<div className="mute">{i.id}</div></td><td className="num">{usd(i.amountUsd)}</td><td>{dayOf(i.due)}</td><td>{i.paid ? <span className="tag ok">paid</span> : <span className="mute">not yet</span>}</td><td>{i.paid ? <ActionButton url="/api/finance/paid" body={{ invoiceId: i.id, undo: true }} label="Undo" alt done="Marked as not paid" /> : <ActionButton url="/api/finance/paid" body={{ invoiceId: i.id }} label="Money received" ask="Yes, it is in my account" done={`${i.id} is paid`} />}</td></tr>)}</tbody></table></Table> : <p className="mute">No invoices yet.</p>}
      <p><Link href="/orders">All orders</Link></p>
    </div>
  );
}
