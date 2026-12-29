import Link from "next/link";
import { load } from "@/lib/store";
import { LeadTools } from "@/components/Actions";
import { ProspectingPanel } from "@/components/Prospecting";
import { SendLetter } from "@/components/Letter";
import { letterFor } from "@/lib/sales/letter";
import { Table } from "@/components/Table";
import { Bar, Empty, Head, Kpi, Sec } from "@/components/ui";
import { MARKETS, mailNote } from "@/lib/sales/markets";
import { dayOf } from "@/lib/format";

export const metadata = { title: "Lead finder" };
export const dynamic = "force-dynamic";

export default function Leads() {
  const s = load(), leads = [...s.leads].sort((a, b) => b.score - a.score), count = (t: string) => s.leads.filter((l) => l.tier === t).length;
  const toSend = s.proposals.filter((p) => p.status === "approved" && p.action.type === "send_outreach" && p.detail && Date.now() - Date.parse(p.decidedAt ?? "") < 7 * 86400000).slice(0, 8).flatMap((p) => { const l = s.leads.find((x) => x.id === (p.action.data as { leadId?: string }).leadId); return l ? [{ p, l }] : []; });
  return (
    <div>
      <Head title="Lead finder" how={<><p>Every day it searches the web for companies in the markets that pay best. It refuses producers, shops and doubles, opens the pages behind every claim, checks the company in the public GLEIF registry, scans its website for products and contacts, scores it with rules you can read, and writes a first message for you to approve.</p><p>It never reads LinkedIn by itself: use an export from Sales Navigator or paste by hand. Markets that count most: {s.settings.priorityMarkets.join(", ")}.</p></>}>Importers and distributors worldwide, best first, with a message ready.</Head>
      <div className="kpis"><Kpi n={s.leads.length}>companies</Kpi><Kpi n={count("A")}>top leads</Kpi><Kpi n={count("B")}>good leads</Kpi><Kpi n={s.leads.filter((l) => l.status === "contacted").length}>contacted</Kpi></div>
      {toSend.length > 0 && <><Sec title="Approved, for you to send" />{toSend.map(({ p, l }) => { const x = letterFor(l, p.detail!); return <div className="card row" key={p.id} style={{ justifyContent: "space-between" }}><div><Link href={`/leads/${l.id}`}><b>{l.companyName}</b></Link><div className="mute">{l.country}, {l.email ?? l.website ?? "no contact yet"}. {mailNote(l.country)}</div></div>{x && <SendLetter l={x} />}</div>; })}</>}
      <ProspectingPanel markets={MARKETS.map((m) => m.name)} />
      <Sec title="All companies" />
      {leads.length ? <Table find="companies"><table>
        <thead><tr><th>Company</th><th>Score</th><th>Country</th><th>Type</th><th>Contact</th><th>Checked</th><th>Status</th><th>Next</th></tr></thead>
        <tbody>{leads.map((l) => <tr key={l.id}><td><Link href={`/leads/${l.id}`}>{l.companyName}</Link><div className="mute">{l.source}</div></td><td data-v={l.score}><div className="row" style={{ margin: 0, gap: 8, flexWrap: "nowrap" }}><b>{l.score}</b><Bar part={l.score / 100} tone={l.tier === "A" ? "ok" : l.tier === "B" ? "" : "cool"} label={`${l.score} of 100, tier ${l.tier}`} /></div></td><td>{l.country}</td><td>{l.type}</td><td>{l.contactName ?? "-"}{l.contactTitle ? <div className="mute">{l.contactTitle}</div> : null}</td><td>{l.verification?.found ? <span className="tag ok" title={l.legalName}>registered</span> : l.verification ? <span className="tag medium">not in the registry</span> : <span className="mute">not yet</span>}</td><td>{l.status === "rfq" ? "asked for a price" : l.status}</td><td data-v={l.nextAction ?? "9"}>{l.nextAction ? dayOf(l.nextAction) : "-"}</td></tr>)}</tbody>
      </table></Table> : <Empty title="No companies yet">Start a search above, or import a list below.</Empty>}
      <LeadTools />
    </div>
  );
}
