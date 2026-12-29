import Link from "next/link";
import { load } from "@/lib/store";
import { receivables, cashGap } from "@/lib/agents/finance";
import { ActionButton, ProposalCard } from "@/components/Actions";
import { Table } from "@/components/Table";
import { Empty, Head, Kpi, Sec } from "@/components/ui";
import { dayOf, usd } from "@/lib/format";

export const metadata = { title: "Finance" };
export const dynamic = "force-dynamic";

export default function Finance() {
  const s = load(), r = receivables(s), gap = cashGap(s), props = s.proposals.filter((p) => p.status === "pending" && p.agent === "Finance agent");
  const sum = (l: typeof r) => l.reduce((a, x) => a + x.invoice.amountUsd, 0), late = r.filter((x) => x.status === "overdue"), soon = r.filter((x) => x.status === "due-soon"), rest = r.filter((x) => x.status !== "overdue" && x.status !== "due-soon"), all = Math.max(1, sum(r));
  return (
    <div>
      <Head title="Finance" actions={late.length + soon.length > 0 ? <ActionButton url="/api/finance/reminders" label="Write reminders" kind="go" done="{created} new on Today for your approval" /> : undefined}>Who owes you, what you owe suppliers, and what stays. KCMAS never moves money.</Head>
      <div className="kpis"><Kpi n={usd(sum(late))} hot={late.length > 0}>late, {late.length} {late.length === 1 ? "invoice" : "invoices"}</Kpi><Kpi n={usd(sum(soon))}>due soon</Kpi><Kpi n={usd(sum(rest))}>due later</Kpi><Kpi n={usd(gap.totalGapUsd)}>to pay suppliers beyond down payments</Kpi></div>
      {r.length > 0 && <div role="img" aria-label={`Late ${usd(sum(late))}, due soon ${usd(sum(soon))}, later ${usd(sum(rest))}`} style={{ display: "flex", gap: 2, height: 12, borderRadius: 6, overflow: "hidden", marginBottom: 22 }}>{([[late, "var(--bad)"], [soon, "#e08a1e"], [rest, "#6f7f8f"]] as const).map(([l, c], i) => sum(l) > 0 && <i key={i} style={{ width: `${(100 * sum(l)) / all}%`, background: c }} />)}</div>}
      {props.map((p) => <ProposalCard key={p.id} p={p} />)}
      <Sec title="Unpaid invoices" />
      {r.length ? <Table find="invoices"><table>
        <thead><tr><th>Buyer</th><th>For</th><th className="num">Amount</th><th>Due</th><th>Status</th><th></th></tr></thead>
        <tbody>{r.map((x) => <tr key={x.invoice.id}><td>{x.order ? <Link href={`/orders/${x.order.id}`}>{x.order.buyer}</Link> : "-"}<div className="mute">{x.invoice.id}</div></td><td>{x.invoice.kind === "DP" ? "Down payment" : x.invoice.kind}</td><td className="num"><b>{usd(x.invoice.amountUsd)}</b></td><td data-v={x.invoice.due}>{dayOf(x.invoice.due)}</td><td data-v={x.daysToDue}><span className={"tag " + (x.status === "overdue" ? "high" : x.status === "due-soon" ? "medium" : "")}>{x.status === "overdue" ? `${-x.daysToDue} days late` : `in ${x.daysToDue} days`}</span></td><td><ActionButton url="/api/finance/paid" body={{ invoiceId: x.invoice.id }} label="Money received" ask="Yes, it is in my account" alt done={`${x.invoice.id} is paid`} /></td></tr>)}</tbody>
      </table></Table> : s.invoices.length ? <Empty title="Everything is paid">New invoices appear here when an order is made.</Empty> : <Empty title="No invoices yet">When you approve an order, KCMAS makes the invoice for the down payment here, and later the one for the rest.</Empty>}
      <p className="mute" hidden={!r.length}>Press &ldquo;Money received&rdquo; when it is in your bank account. After a down payment the invoice for the rest is made by itself, and the order can go to the supplier. You can undo it on the order&apos;s page.</p>
      {gap.rows.length > 0 && <><Sec title="Can the down payments pay the suppliers?" /><Table><table>
        <thead><tr><th>Order</th><th className="num">Supplier costs</th><th className="num">Down payment received</th><th className="num">Missing</th><th className="num">You earn</th><th className="num">Markup</th></tr></thead>
        <tbody>{gap.rows.map((g) => <tr key={g.orderId}><td><Link href={`/orders/${g.orderId}`}>{g.orderId}</Link></td><td className="num">{usd(g.needUsd)}</td><td className="num">{usd(g.dpReceivedUsd)}</td><td className={"num " + (g.gapUsd ? "bad" : "ok")}>{g.gapUsd ? usd(g.gapUsd) : "covered"}</td><td className="num">{usd(g.grossMarginUsd)}</td><td className="num">{g.markupPct}%</td></tr>)}</tbody>
      </table></Table></>}
    </div>
  );
}
