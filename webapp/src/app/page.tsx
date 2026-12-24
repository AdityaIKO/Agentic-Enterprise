import Link from "next/link";
import { load } from "@/lib/store";
import { briefing } from "@/lib/agents/briefing";
import { receivables } from "@/lib/agents/finance";
import { Decisions } from "@/components/Actions";
import { Head, Kpi, Sec } from "@/components/ui";
import { Icon } from "@/components/Icon";
import { usd, when } from "@/lib/format";
import { AskBox } from "@/components/Forms2";
import { codeLabel } from "@/lib/feedback-shared";
import { moves, pipeline } from "@/lib/sales/money";
import { autopilotOf } from "@/lib/sales/autopilot";
import { AutopilotBar } from "@/components/Sales";
import { dayFor, localDate } from "@/lib/content/day";
import { LINES } from "@/lib/content/lines";

export const dynamic = "force-dynamic";

const STATE: Record<string, string> = { brief: "The idea is ready, editing has not started", editing: "The team is editing", "in-review": "In review", "awaiting-owner": "Ready for your OK", approved: "Approved, goes out at the posting times", changes: "Being changed as you asked", skipped: "Skipped today", done: "Delivered", failed: "Editing failed" };
export default async function Home({ searchParams }: { searchParams: Promise<{ ask?: string }> }) {
  const { ask } = await searchParams, s = load(), h = new Date().getHours(), hello = h < 11 ? "Good morning" : h < 15 ? "Good afternoon" : "Good evening";
  const items = briefing(s).filter((i) => !(i.agent === "Governance" && i.href === "/")), urgent = items.filter((i) => i.priority === 1), soon = items.filter((i) => i.priority === 2), info = items.filter((i) => i.priority === 3);
  const rejected = s.proposals.filter((p) => p.status === "rejected").sort((a, b) => (b.decidedAt ?? "").localeCompare(a.decidedAt ?? "")).slice(0, 5);
  const open = s.orders.filter((o) => o.status !== "closed" && o.status !== "shipped"), unpaid = receivables(s), due = unpaid.reduce((a, r) => a + r.invoice.amountUsd, 0), late = unpaid.filter((r) => r.status === "overdue").length;
  const money = pipeline(s), todo = moves(s), worth = new Map(todo.filter((m) => m.ready).map((m) => [m.ready!, m.usd]));
  const pending = s.proposals.filter((p) => p.status === "pending").sort((a, b) => (worth.get(b.id) ?? 0) - (worth.get(a.id) ?? 0));   // the decision that earns the most comes first
  const day = dayFor(s, localDate()), pics = day?.versions.find((v) => v.id === day.chosen)?.renders.filter((r) => r.file && !r.error) ?? [], url = (f: string) => `/api/content/file?p=${encodeURIComponent(f)}`;
  const line = [pending.length ? `${pending.length} ${pending.length === 1 ? "decision waits" : "decisions wait"} for you` : "Nothing waits for your decision", urgent.length ? `${urgent.length} urgent` : ""].filter(Boolean).join(", ");
  const Todo = ({ list, tone }: { list: typeof items; tone: string }) => <>{list.map((i, k) => <li key={`${tone}${k}`}><Link className="line" href={i.href}><i className={`dot ${tone}`} /><span>{i.text}<small>{i.agent}</small></span><Icon name="arrow" size={18} /></Link></li>)}</>;
  return (
    <div>
      <Head title={`${hello}.`}>{line}.</Head>
      {money.deals > 0 ? <div className="gain"><b>{usd(money.expected)}</b><p>expected profit from {money.deals} open {money.deals === 1 ? "deal" : "deals"}.{money.example && <> These still use the example prices. <Link href="/products">Enter your own prices</Link> and the amounts are real.</>}</p></div>
        : money.example && <div className="card row" style={{ justifyContent: "space-between" }}><span><b>Enter your own prices first.</b> <span className="mute">Then quotes are prepared for you with your real margin.</span></span><Link className="btn" href="/products">Open prices</Link></div>}
      <div className="kpis">
        <Kpi n={open.length} href="/orders">open orders</Kpi><Kpi n={usd(due)} href="/finance" hot={late > 0}>unpaid{late ? `, ${late} late` : ""}</Kpi><Kpi n={s.shipments.length} href="/orders">shipments under way</Kpi><Kpi n={s.leads.filter((l) => l.tier === "A" && ["new", "verified"].includes(l.status)).length} href="/leads">top leads not contacted</Kpi>
      </div>
      <div className="split">
        <div>
          <Decisions list={pending.map((p) => (p.id === day?.proposalId ? { ...p, pictures: pics.slice(0, 6).map((r) => ({ src: url(r.thumb ?? r.file), name: r.platform })) } : p))} />
          {todo.length > 0 && <><Sec title="What earns the most now" /><ol className="todo card" style={{ padding: "6px 16px" }}>{todo.slice(0, 6).map((m, i) => <li key={`${m.kind}-${m.ref}`}><Link className="line" href={m.ready ? `/#${m.ready}` : m.href}><span className="n" style={{ flex: "none" }}>{i + 1}</span><span style={{ flex: 1 }}>{m.what}<small>{m.why}</small></span>{m.ready && <span className="tag ok">ready to decide</span>}<Icon name="arrow" size={18} /></Link></li>)}</ol></>}
          <Sec title="Ask the team" id="ask" /><AskBox start={ask} />
        </div>
        <div>
          <Sec title="Needs attention" />
          <ul className="todo card" style={{ padding: "6px 16px" }}><Todo list={urgent} tone="high" /><Todo list={soon} tone="medium" />{!urgent.length && !soon.length && <li><p className="mute" style={{ margin: "10px 0" }}>Nothing urgent today.</p></li>}</ul>
          {info.length > 0 && <details className="more"><summary>{info.length} more, good to know</summary><ul className="todo"><Todo list={info} tone="low" /></ul></details>}
          <Sec title="Today's content" href="/content" link="Open the studio" />
          <div className="card">{day ? <><b>{LINES.find((l) => l.id === day.line)?.name}</b><p className="mute" style={{ margin: "2px 0 10px" }}>{STATE[day.status] ?? day.status}</p>{pics.length > 0 && <Link href="/content" className="thumbs">{pics.slice(0, 4).map((r) => <span key={r.platform} className="thumb" style={{ width: 76, height: 104 }}><img src={url(r.thumb ?? r.file)} alt={r.platform} loading="lazy" /></span>)}</Link>}</> : <p className="mute" style={{ margin: 0 }}>The idea of the day comes at the time set in the studio&apos;s schedule.</p>}</div>
          <Sec title="Prepared for you" /><AutopilotBar v={autopilotOf(s)} />
        </div>
      </div>
      {rejected.length > 0 && <details className="more"><summary>Recently rejected ({rejected.length})</summary><ul className="todo card" style={{ padding: "6px 16px" }}>{rejected.map((p) => <li key={p.id} style={{ padding: "10px 4px" }}>{p.title}<small className="mute" style={{ display: "block" }}>{codeLabel(p.reason?.code)}{p.reason?.text ? `: ${p.reason.text}` : ""}{p.decidedAt ? `, ${when(p.decidedAt)}` : ""}{p.redraftNote ? `. ${p.redraftNote}` : p.redraftId ? `. Second try: ${p.redraftId}` : ""}</small></li>)}</ul><p className="mute">Repeated reasons become rules you can confirm on <Link href="/feedback">Goals and rules</Link>.</p></details>}
    </div>
  );
}
