import Link from "next/link";
import { load } from "@/lib/store";
import { LeadTools } from "@/components/Actions";
import { ProspectingPanel } from "@/components/Prospecting";
import { SendLetter } from "@/components/Letter";
import { letterFor } from "@/lib/sales/letter";
import { Table } from "@/components/Table";
import { Bar, Empty, Head, Kpi, Sec } from "@/components/ui";
import { MARKETS, mailNote } from "@/lib/sales/markets";
import { ago, dayOf } from "@/lib/format";
import { clocks, outbox, post, sendCheck } from "@/lib/mail/outbox";
import { MailRow, SendIt } from "@/components/Outbox";
import { AddMail, SentIt, StandList } from "@/components/Stand";
import { handLetters, isContacted, outreachOf, standOf } from "@/lib/sales/stand";
import type { Lead } from "@/lib/types";

export const metadata = { title: "Lead finder" };
export const dynamic = "force-dynamic";
const WEEK = 7 * 86_400_000;
/** What the list shows. The first is the normal one: companies nobody wrote to yet. */
const VIEWS: Record<string, { name: string; title: string; is: (l: Lead) => boolean }> = {
  open: { name: "Not contacted", title: "Companies to write to", is: (l) => !isContacted(l) && !["lost", "skip"].includes(l.status) },
  week: { name: "Found this week", title: "Found in the last 7 days", is: (l) => Date.now() - Date.parse(l.createdAt) < WEEK },
  a: { name: "Top leads", title: "Top leads", is: (l) => l.tier === "A" }, b: { name: "Good leads", title: "Good leads", is: (l) => l.tier === "B" },
  aside: { name: "Set aside", title: "Set aside", is: (l) => ["lost", "skip"].includes(l.status) }, all: { name: "All", title: "All companies", is: () => true },
};

export default async function Leads({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const { show = "open" } = await searchParams, view = VIEWS[show] ? show : "open", s = load(), n = (k: string) => s.leads.filter(VIEWS[k].is).length, leads = s.leads.filter(VIEWS[view].is).sort((a, b) => (view === "week" ? b.createdAt.localeCompare(a.createdAt) : 0) || b.score - a.score), contacted = s.leads.filter(isContacted).length, box = post.box(), last = s.sales?.prospecting?.runs.at(-1);
  const row = (m: ReturnType<typeof outbox>[number]) => { const l = s.leads.find((x) => x.id === m.leadId); return { ...m, name: l?.companyName ?? m.to, country: l?.country ?? "", ...clocks(m.sentAt ?? m.at, l?.country ?? "") }; }, mails = outbox(s);
  const going = mails.filter((m) => ["waiting", "sending"].includes(m.status)).map(row), out = mails.filter((m) => m.status === "sent" && Date.now() - Date.parse(m.sentAt ?? m.at) < WEEK).length;
  const look = mails.filter((m) => (m.status === "unsure" || m.status === "failed" || m.answer?.kind === "bounce") && !m.answer?.kind?.match(/reply|no/) && Date.now() - Date.parse(m.sentAt ?? m.at) < WEEK && !mails.some((x) => x.leadId === m.leadId && x !== m && x.at > m.at && x.status !== "stopped")).map(row).reverse();
  const toSend = handLetters(s).flatMap((p) => { const l = s.leads.find((x) => x.id === outreachOf(p).leadId); return l ? [{ p, l, step: outreachOf(p).step ?? 1 }] : []; }).sort((a, b) => b.l.score - a.l.score);
  return (
    <div>
      <Head title="Lead finder" how={<><p>Every day it searches the web for companies in the markets that pay best. It refuses producers, shops and doubles, opens the pages behind every claim, checks the company in the public GLEIF registry, scans its website for products and contacts, scores it with rules you can read, and writes a first message for you to approve.</p><p>A company moves to Contacted when a letter is really out: by itself when KCMAS sent it or when it finds your own mail to them in the Sent folder, or when you press I sent it. Until then it stays here, and no second letter is written.</p><p>It never reads LinkedIn by itself: use an export from Sales Navigator or paste by hand. Markets that count most: {s.settings.priorityMarkets.join(", ")}.</p></>}>Importers and distributors worldwide, best first, with a message ready.{last ? ` Last search: ${ago(last.t)}, ${last.arm.market}, ${last.kept.length} new.` : ""}</Head>
      <div className="kpis"><Kpi n={s.leads.length} href="/leads?show=all#list">companies</Kpi><Kpi n={n("week")} href="/leads?show=week#list">found this week</Kpi><Kpi n={n("a")} href="/leads?show=a#list">top leads</Kpi><Kpi n={n("b")} href="/leads?show=b#list">good leads</Kpi><Kpi n={contacted} href="/leads/contacted">contacted</Kpi></div>
      {look.length > 0 && <><Sec title="Please look at this" />{look.map((m) => <MailRow key={m.id} m={m} />)}</>}
      {going.length > 0 && <><Sec title="KCMAS sends these itself" />{going.map((m) => <MailRow key={m.id} m={m} />)}</>}
      {toSend.length > 0 && <><div id="send" /><Sec title={`Approved, for you to send (${toSend.length})`} /><p className="mute">{box ? `Send the letter. When you send it by e-mail from ${box.user}, KCMAS sees it within ten minutes and moves the company to Contacted. For a contact form, or another address, press I sent it.` : "Send the letter, then press I sent it. The company moves to Contacted."}</p>{toSend.map(({ p, l, step }) => { const x = letterFor(l, p.detail!); return <div className="card row lead-send" key={p.id}>
        <div><Link href={`/leads/${l.id}`}><b>{l.companyName}</b></Link>{step > 1 && <span className="tag"> letter {step} of 3</span>}<div className="mute">{l.country}, {l.email ?? l.website ?? "no contact yet"}. {mailNote(l.country)}</div><div className="mute">Found {dayOf(l.createdAt)}, approved {dayOf(p.decidedAt)}.{p.byHand?.renewed ? <b> New text on {dayOf(p.byHand.renewed)}: read it before you send it.</b> : null}</div></div><StandList id={l.id} name={l.companyName} stand="hand" />
        {x && <SendLetter l={x}><SentIt id={l.id} name={l.companyName} step={step} /></SendLetter>}{box && <SendIt id={p.id} renewed={!!p.byHand?.renewed} check={sendCheck(s, l, p.detail!, step, box)} />}{!l.email && <AddMail id={l.id} />}</div>; })}</>}
      {box ? out > 0 && <p className="mute">KCMAS sent {out} {out === 1 ? "letter" : "letters"} in the last 7 days. <Link href="/leads/contacted">See them under Contacted</Link></p> : <div className="card row" style={{ justifyContent: "space-between" }}><span><b>KCMAS can send your approved letters itself.</b> <span className="mute">It needs its own mailbox at your domain, for example sales@krakacoal.com. In Terminal, in the webapp folder:</span> <code>npm run mail:setup</code></span></div>}
      <ProspectingPanel markets={MARKETS.map((m) => m.name)} names={Object.fromEntries(s.leads.map((l) => [l.id, l.companyName]))} />
      <div id="list" /><Sec title={VIEWS[view].title} />
      <nav className="chips" aria-label="Which companies" style={{ marginBottom: 14 }}>{(["open", "week", "a", "b", "aside", "all"] as const).map((k) => <Link key={k} className="chip" scroll={false} aria-current={view === k ? "page" : undefined} href={`/leads?show=${k}`}>{VIEWS[k].name} <i>{n(k)}</i></Link>)}<Link className="chip" href="/leads/contacted">Contacted <i>{contacted}</i></Link></nav>
      {leads.length ? <Table key={view} find="companies"><table>
        <thead><tr><th>Company</th><th>Score</th><th>Found</th><th>Country</th><th>Contact</th><th>Checked</th><th>Where it stands</th></tr></thead>
        <tbody>{leads.map((l) => { const st = standOf(s, l); return <tr key={l.id}><td><Link href={`/leads/${l.id}`}>{l.companyName}</Link><div className="mute">{[l.type !== "unknown" && l.type, l.source !== "buyer researcher" && l.source].filter(Boolean).join(", ")}</div></td><td data-v={l.score}><div className="row" style={{ margin: 0, gap: 8, flexWrap: "nowrap" }}><b>{l.score}</b><Bar part={l.score / 100} tone={l.tier === "A" ? "ok" : l.tier === "B" ? "" : "cool"} label={`${l.score} of 100, tier ${l.tier}`} /></div></td><td data-v={Date.parse(l.createdAt) || 0} style={{ whiteSpace: "nowrap" }}>{dayOf(l.createdAt)}</td><td>{l.country}</td><td style={{ overflowWrap: "anywhere" }}>{l.contactName ?? l.email ?? "-"}{l.contactTitle ? <div className="mute">{l.contactTitle}</div> : null}</td><td>{l.verification?.found ? <span className="tag ok" title={l.legalName}>registered</span> : l.verification ? <span className="tag medium">not in the registry</span> : <span className="mute">not yet</span>}</td><td data-v={st}><StandList id={l.id} name={l.companyName} stand={st} /></td></tr>; })}</tbody>
      </table></Table> : <Empty title={view === "open" ? "Everybody here has a letter" : "Nothing here"}>{s.leads.length ? <>Choose another list above, or look at <Link href="/leads/contacted">Contacted</Link>.</> : "Start a search above, or import a list below."}</Empty>}
      <LeadTools />
    </div>
  );
}
