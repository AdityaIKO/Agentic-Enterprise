import Link from "next/link";
import { load } from "@/lib/store";
import { liveRecords, linksOf, recentChanges, STAGES, SIDE, STAGE_NAME, type Stage } from "@/lib/agents/registry";
import { urgencyOf, interestOf } from "@/lib/leads/interest";
import { LeadEditor, LinkPicker } from "@/components/Registry";
import { ActionButton } from "@/components/Actions";

export const dynamic = "force-dynamic";

const ALL: Stage[] = [...STAGES, ...SIDE];
const day = (t?: string) => (t ? t.slice(0, 10) : "");

export default async function RegistryPage({ searchParams }: { searchParams: Promise<{ stage?: string; origin?: string; lead?: string }> }) {
  const q = await searchParams, s = load();
  const live = liveRecords(s).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const rows = live.filter((r) => (!q.stage || r.stage === q.stage) && (!q.origin || r.origin === q.origin));
  const counts = Object.fromEntries(ALL.map((st) => [st, live.filter((r) => r.stage === st).length]));
  const sel = q.lead ? live.find((r) => r.id === q.lead) : undefined;
  const stages = ALL.map((st) => [st, STAGE_NAME[st]] as [string, string]);
  const opts = live.map((r) => [r.id, `${r.id} ${r.name}`] as [string, string]);
  const unInq = s.inquiries.filter((i) => !i.leadId), unOrd = s.orders.filter((o) => !o.leadId);
  const week = recentChanges(s, 7);
  const href = (p: Record<string, string | undefined>) => "/registry?" + new URLSearchParams(Object.entries({ stage: q.stage, origin: q.origin, ...p }).filter(([, v]) => v) as [string, string][]).toString();
  return (
    <div>
      <h2>Lead registry</h2>
      <p className="lead">One record per lead, with one ID that every inquiry, proposal, order, invoice and shipment carries. The stage moves forward by itself from what happens in the app, and every move keeps its reason. Marking a lead lost and merging two leads wait for you on Today. Your own note stays as you write it.</p>

      <div className="row" style={{ gap: 8, alignItems: "center" }}><ActionButton url="/api/registry/sync" label="Update now" alt /><span className="mute">The registry also updates on every message, decision and every 10 minutes.</span></div>
      <div className="row" style={{ flexWrap: "wrap", gap: 6, margin: "8px 0" }}>
        <Link className={`tag ${!q.stage ? "ok" : ""}`} href={href({ stage: undefined })}>all {live.length}</Link>
        {ALL.map((st) => <Link key={st} className={`tag ${q.stage === st ? "ok" : ""}`} href={href({ stage: st })}>{STAGE_NAME[st]} {counts[st]}</Link>)}
        <span className="mute" style={{ marginLeft: 8 }}>Origin:</span>
        <Link className={`tag ${!q.origin ? "ok" : ""}`} href={href({ origin: undefined })}>both</Link>
        <Link className={`tag ${q.origin === "inbound" ? "ok" : ""}`} href={href({ origin: "inbound" })}>inbound</Link>
        <Link className={`tag ${q.origin === "outbound" ? "ok" : ""}`} href={href({ origin: "outbound" })}>outbound</Link>
      </div>

      {sel && (() => {
        const L = linksOf(s, sel), b = sel.buyerId ? s.buyers?.[sel.buyerId] : undefined, i = b ? interestOf(s, b) : undefined, u = b && i ? urgencyOf(b, i.level) : undefined;
        return (
          <div className="card">
            <div><span className="tag">{sel.id}</span><span className="tag">{sel.origin}</span>{b?.code && <span className="tag">{b.code}</span>}</div>
            <p style={{ margin: "6px 0 2px" }}><b>{sel.name}</b> · stage <b>{STAGE_NAME[sel.stage]}</b> since {day(sel.stageSince)}{i ? ` · interest ${i.level}` : ""}{u ? ` · follow-up ${u.urgency}${u.due ? ` (${u.due})` : ""}` : ""}</p>
            {sel.note && <p>Your note: <b>{sel.note.text}</b> <span className="mute">({day(sel.note.t)})</span></p>}
            <LeadEditor id={sel.id} stage={sel.stage} note={sel.note?.text} stages={stages} />
            <h3>Linked records</h3>
            <p className="mute">
              Inquiries: {L.inquiries.join(", ") || "none"} · Proposals: {L.proposals.join(", ") || "none"} · Orders: {L.orders.join(", ") || "none"} · Invoices: {L.invoices.join(", ") || "none"} · Shipments: {L.shipments.join(", ") || "none"}
              {b && <> · conversation on <Link href="/customers">Customers</Link> ({b.code ?? b.name})</>}
            </p>
            <h3>Stage history</h3>
            <table><tbody>{[...sel.history].reverse().map((h, i) => <tr key={i}><td style={{ width: 100 }}>{day(h.t)}</td><td>{h.from ? `${STAGE_NAME[h.from]} → ` : ""}<b>{STAGE_NAME[h.to]}</b></td><td>{h.reason}</td><td className="mute">{h.by}</td></tr>)}</tbody></table>
          </div>
        );
      })()}

      <table>
        <thead><tr><th>Lead</th><th>Stage</th><th>Since</th><th>Your note</th><th>Linked</th><th>Last change</th></tr></thead>
        <tbody>
          {rows.slice(0, 300).map((r) => { const L = linksOf(s, r), last = r.history.at(-1)!; return (
            <tr key={r.id}>
              <td><Link href={href({ lead: r.id })}><b>{r.id}</b></Link><br />{r.name}<br /><span className="mute">{r.origin}</span></td>
              <td>{STAGE_NAME[r.stage]}</td><td>{day(r.stageSince)}</td>
              <td>{r.note?.text ?? <span className="mute">none</span>}</td>
              <td className="mute">{L.inquiries.length} inq · {L.orders.length} orders · {L.proposals.length} proposals</td>
              <td className="mute">{last.reason}</td>
            </tr>); })}
          {!rows.length && <tr><td colSpan={6} className="mute">No leads at this stage.</td></tr>}
        </tbody>
      </table>

      <h3>Changes in the last 7 days ({week.length})</h3>
      <table><tbody>{week.slice(0, 30).map(({ r, h }, i) => <tr key={i}><td style={{ width: 100 }}>{day(h.t)}</td><td><Link href={href({ lead: r.id })}>{r.id}</Link> {r.name}</td><td>{STAGE_NAME[h.from!]} → <b>{STAGE_NAME[h.to]}</b></td><td className="mute">{h.reason}</td></tr>)}
        {!week.length && <tr><td className="mute">No stage changes this week.</td></tr>}</tbody></table>

      <h3>Not linked to a lead ({unInq.length + unOrd.length})</h3>
      <p className="mute">The registry links by phone number, buyer profile and buyer name. What it could not match is listed here for you to link.</p>
      <table><tbody>
        {unInq.map((i) => <tr key={i.id}><td>Inquiry {i.id}</td><td>{i.parsed.buyerName ?? i.source?.from ?? "unknown buyer"}: {i.raw.slice(0, 80)}</td><td><LinkPicker kind="inquiry" id={i.id} options={opts} /></td></tr>)}
        {unOrd.map((o) => <tr key={o.id}><td>Order {o.id}</td><td>{o.buyer}, {o.country}</td><td><LinkPicker kind="order" id={o.id} options={opts} /></td></tr>)}
        {!unInq.length && !unOrd.length && <tr><td className="mute">Everything is linked.</td></tr>}
      </tbody></table>
    </div>
  );
}
