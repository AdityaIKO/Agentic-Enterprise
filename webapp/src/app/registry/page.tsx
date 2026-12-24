import Link from "next/link";
import { load } from "@/lib/store";
import { liveRecords, linksOf, recentChanges, STAGES, SIDE, STAGE_NAME, type Stage } from "@/lib/agents/registry";
import { urgencyOf, interestOf } from "@/lib/leads/interest";
import { LeadEditor, LinkPicker } from "@/components/Registry";
import { ActionButton } from "@/components/Actions";
import { Table } from "@/components/Table";
import { Empty, Head, Sec } from "@/components/ui";
import { dayOf } from "@/lib/format";

export const metadata = { title: "Lead registry" };
export const dynamic = "force-dynamic";
const ALL: Stage[] = [...STAGES, ...SIDE];

export default async function RegistryPage({ searchParams }: { searchParams: Promise<{ stage?: string; origin?: string; lead?: string; view?: string }> }) {
  const q = await searchParams, s = load(), live = liveRecords(s).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), rows = live.filter((r) => (!q.stage || r.stage === q.stage) && (!q.origin || r.origin === q.origin));
  const sel = q.lead ? live.find((r) => r.id === q.lead) : undefined, stages = ALL.map((st) => [st, STAGE_NAME[st]] as [string, string]), opts = live.map((r) => [r.id, `${r.id} ${r.name}`] as [string, string]);
  const unInq = s.inquiries.filter((i) => !i.leadId), unOrd = s.orders.filter((o) => !o.leadId), week = recentChanges(s, 7), list = q.view === "list";
  const href = (p: Record<string, string | undefined>) => "/registry?" + new URLSearchParams(Object.entries({ stage: q.stage, origin: q.origin, view: q.view, ...p }).filter(([, v]) => v) as [string, string][]).toString();
  const used = ALL.filter((st) => rows.some((r) => r.stage === st) || ["new", "engaged", "quoted", "order", "paid"].includes(st));
  return (
    <div>
      <Head title="Lead registry" actions={<><Link className="chip" aria-current={!list} href={href({ view: undefined })}>Board</Link><Link className="chip" aria-current={list} href={href({ view: "list" })}>List</Link></>} how={<p>One record per lead, with one number that every inquiry, proposal, order, invoice and shipment carries. The stage moves forward by itself from what happens in the app, and every move keeps its reason. Marking a lead lost and joining two leads wait for you on Today. The registry updates with every message and decision, and every 10 minutes.</p>}>Every lead from first contact to repeat orders. It moves by itself.</Head>
      <div className="row"><Link className="chip" aria-current={!q.origin} href={href({ origin: undefined })}>All <i>{live.length}</i></Link><Link className="chip" aria-current={q.origin === "inbound"} href={href({ origin: "inbound" })}>They wrote first <i>{live.filter((r) => r.origin === "inbound").length}</i></Link><Link className="chip" aria-current={q.origin === "outbound"} href={href({ origin: "outbound" })}>We found them <i>{live.filter((r) => r.origin === "outbound").length}</i></Link>{q.stage && <Link className="chip" aria-current href={href({ stage: undefined })}>{STAGE_NAME[q.stage as Stage]} only, show all</Link>}<span style={{ marginInlineStart: "auto" }}><ActionButton url="/api/registry/sync" label="Update now" alt done="Registry is up to date" /></span></div>

      {sel && (() => { const L = linksOf(s, sel), b = sel.buyerId ? s.buyers?.[sel.buyerId] : undefined, i = b ? interestOf(s, b) : undefined, u = b && i ? urgencyOf(b, i.level) : undefined, link = (ids: string[], base: string) => ids.length ? ids.map((x, k) => <span key={x}>{k ? ", " : ""}<Link href={`${base}/${x}`}>{x}</Link></span>) : "none"; return (
        <div className="card pending" id="lead"><div className="row" style={{ marginTop: 0, justifyContent: "space-between" }}><b style={{ fontSize: 19 }}>{sel.name}</b><Link className="btn sm alt" href={href({ lead: undefined })}>Close</Link></div>
          <p className="mute">{sel.id}{b?.code ? `, ${b.code}` : ""}. {STAGE_NAME[sel.stage]} since {dayOf(sel.stageSince)}{i ? `, interest ${i.level}` : ""}{u ? `, follow-up ${u.urgency}${u.due ? ` (${dayOf(u.due)})` : ""}` : ""}</p>
          <LeadEditor id={sel.id} stage={sel.stage} note={sel.note?.text} stages={stages} />
          <dl className="kv" style={{ marginTop: 16 }}><div><dt>Inquiries</dt><dd>{link(L.inquiries, "/inquiries")}</dd></div><div><dt>Orders</dt><dd>{link(L.orders, "/orders")}</dd></div><div><dt>Invoices</dt><dd>{L.invoices.join(", ") || "none"}</dd></div><div><dt>Shipments</dt><dd>{L.shipments.join(", ") || "none"}</dd></div><div><dt>Decisions</dt><dd>{L.proposals.join(", ") || "none"}</dd></div>{b && <div><dt>Conversation</dt><dd><Link href={`/customers/${b.id}`}>{b.name}</Link></dd></div>}</dl>
          <details className="more"><summary>How it got here ({sel.history.length})</summary><ul className="todo">{[...sel.history].reverse().map((h, k) => <li key={k} style={{ padding: "9px 0" }}>{h.from ? `${STAGE_NAME[h.from]} to ` : ""}<b>{STAGE_NAME[h.to]}</b>: {h.reason}<small>{dayOf(h.t)}, {h.by}</small></li>)}</ul></details></div>); })()}

      {!rows.length ? <Empty title="No leads here yet">They appear from inquiries, WhatsApp and the <Link href="/leads">Lead finder</Link>.</Empty> : list ? <Table find="leads"><table>
        <thead><tr><th>Lead</th><th>Stage</th><th>Since</th><th>Your note</th><th>Last change</th></tr></thead>
        <tbody>{rows.slice(0, 400).map((r) => <tr key={r.id}><td><Link href={href({ lead: r.id })}>{r.name}</Link><div className="mute">{r.id}</div></td><td data-v={ALL.indexOf(r.stage)}><span className="tag">{STAGE_NAME[r.stage]}</span></td><td data-v={r.stageSince}>{dayOf(r.stageSince)}</td><td>{r.note?.text ?? <span className="mute">-</span>}</td><td className="mute">{r.history.at(-1)!.reason}</td></tr>)}</tbody></table></Table>
        : <div className="board">{used.map((st) => { const l = rows.filter((r) => r.stage === st); return <section key={st} aria-label={STAGE_NAME[st]}><h4>{STAGE_NAME[st]} <span>{l.length}</span></h4>{l.slice(0, 25).map((r) => <Link key={r.id} href={`${href({ lead: r.id })}#lead`} aria-current={r.id === q.lead}>{r.name}<small>{r.note?.text ?? `since ${dayOf(r.stageSince)}`}</small></Link>)}{l.length > 25 && <Link href={href({ stage: st, view: "list" })}>and {l.length - 25} more</Link>}</section>; })}</div>}

      {week.length > 0 && <details className="more"><summary>Moved in the last 7 days ({week.length})</summary><ul className="todo card" style={{ padding: "6px 16px" }}>{week.slice(0, 30).map(({ r, h }, i) => <li key={i} style={{ padding: "9px 0" }}><Link href={href({ lead: r.id })}>{r.name}</Link>: {STAGE_NAME[h.from!]} to <b>{STAGE_NAME[h.to]}</b><small>{dayOf(h.t)}, {h.reason}</small></li>)}</ul></details>}
      {unInq.length + unOrd.length > 0 && <><Sec title={`Whose are these? (${unInq.length + unOrd.length})`} /><p className="mute">No phone number, buyer or name matched. Choose the lead.</p><Table sort={false}><table><thead><tr><th>Record</th><th>From</th><th>Lead</th></tr></thead><tbody>{unInq.map((i) => <tr key={i.id}><td><Link href={`/inquiries/${i.id}`}>{i.id}</Link></td><td>{i.parsed.buyerName ?? i.source?.from ?? "unknown buyer"}<div className="mute">{i.raw.slice(0, 80)}</div></td><td><LinkPicker kind="inquiry" id={i.id} options={opts} /></td></tr>)}{unOrd.map((o) => <tr key={o.id}><td><Link href={`/orders/${o.id}`}>{o.id}</Link></td><td>{o.buyer}, {o.country}</td><td><LinkPicker kind="order" id={o.id} options={opts} /></td></tr>)}</tbody></table></Table></>}
    </div>
  );
}
