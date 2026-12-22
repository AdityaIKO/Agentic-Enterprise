import { load } from "@/lib/store";
import { briefing } from "@/lib/agents/briefing";
import { receivables } from "@/lib/agents/finance";
import { ProposalCard, ActionButton } from "@/components/Actions";
import { usd } from "@/lib/format";
import Link from "next/link";
import { OrchestratorBox } from "@/components/Forms2";
import { codeLabel } from "@/lib/feedback-shared";
import { moves, pipeline } from "@/lib/sales/money";
import { autopilotOf } from "@/lib/sales/autopilot";
import { AutopilotBar } from "@/components/Sales";

export const dynamic = "force-dynamic";

export default function Home() {
  const s = load();
  const items = briefing(s);
  const rejected = s.proposals.filter((p) => p.status === "rejected").sort((a, b) => (b.decidedAt ?? "").localeCompare(a.decidedAt ?? "")).slice(0, 5);
  const open = s.orders.filter((o) => o.status !== "closed" && o.status !== "shipped");
  const due = receivables(s).reduce((a, r) => a + r.invoice.amountUsd, 0);
  const money = pipeline(s), todo = moves(s), worth = new Map(todo.filter((m) => m.ready).map((m) => [m.ready!, m.usd]));
  const pending = s.proposals.filter((p) => p.status === "pending").sort((a, b) => (worth.get(b.id) ?? 0) - (worth.get(a.id) ?? 0));   // the decision that earns the most comes first
  const tag = (p: number) => (p === 1 ? "high" : p === 2 ? "medium" : "low");
  return (
    <div>
      <h2>Today</h2>
      <p className="lead">Your software agents read the business data every time you open this page. They only propose; nothing changes until you approve. Your suppliers make the charcoal; the agents handle pricing, purchase orders, documents, shipment tracking, payments and marketing around it.</p>
      <div className="kpis">
        <div className="kpi"><b>{open.length}</b>open orders</div>
        <div className="kpi"><b>{pending.length}</b>proposals to approve</div>
        <div className="kpi"><b>{usd(due)}</b>unpaid invoices</div>
        <div className="kpi"><b>{s.shipments.length}</b>active shipments</div>
      </div>

      <h3>What earns the most now</h3>
      <p>{money.deals ? <>Expected profit from {money.deals} open deal(s): <b>{usd(money.expected)}</b>.</> : "No open deals yet. New inquiries and the buyers found on the Leads page show up here by themselves."}{money.example && <span className="warn"> The prices are still the examples the app came with: set yours on <Link href="/products">Products</Link>, then these amounts are real and quotes are prepared for you.</span>}</p>
      {todo.length > 0 && <table><tbody>
        {todo.slice(0, 8).map((m, i) => <tr key={`${m.kind}-${m.ref}`}><td style={{ width: 26 }}>{i + 1}</td><td><Link href={m.href}>{m.what}</Link>{m.ready && <span className="tag ok" style={{ marginLeft: 6 }}>{m.ready} is ready below</span>}<div className="mute">{m.why}</div></td></tr>)}
      </tbody></table>}
      <AutopilotBar v={autopilotOf(s)} />

      <h3>Ask the orchestrator</h3>
      <OrchestratorBox />

      <h3>Needs your attention ({items.length})</h3>
      <table><tbody>
        {items.map((i, k) => (
          <tr key={k}><td style={{ width: 80 }}><span className={"tag " + tag(i.priority)}>{i.priority === 1 ? "urgent" : i.priority === 2 ? "soon" : "info"}</span></td><td style={{ width: 110 }}>{i.agent}</td><td><Link href={i.href}>{i.text}</Link></td></tr>
        ))}
        {!items.length && <tr><td className="mute">Nothing urgent.</td></tr>}
      </tbody></table>

      <h3>Approval inbox ({pending.length})</h3>
      {pending.map((p) => <ProposalCard key={p.id} p={p} />)}
      {!pending.length && <p className="mute">No proposals waiting. Run an agent from Inquiries, Orders, Finance or Marketing.</p>}

      {rejected.length > 0 && <>
        <h3>Recently rejected</h3>
        <table><tbody>
          {rejected.map((p) => <tr key={p.id}><td style={{ width: 90 }}>{p.id}</td><td>{p.title}<br /><span className="mute">{codeLabel(p.reason?.code)}{p.reason?.text ? `: ${p.reason.text}` : ""}{p.decidedAt ? ` · ${p.decidedAt.slice(0, 10)}` : ""}</span></td><td className="mute">{p.redraftNote ?? (p.redraftId ? `Redrafted as ${p.redraftId}` : "")}</td></tr>)}
        </tbody></table>
        <p className="mute">Your reasons and edits are on <Link href="/feedback">Agent feedback</Link>, where repeated ones become rules you can confirm.</p>
      </>}

      <h3>Demo data</h3>
      <p className="mute">The app starts with illustrative data (not KrakaCoal's real prices). Edit producers and settings to your real numbers, or reset.</p>
      <ActionButton url="/api/reset" label="Reset demo data" alt />
    </div>
  );
}
