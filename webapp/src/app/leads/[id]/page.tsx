import Link from "next/link";
import { notFound } from "next/navigation";
import { load } from "@/lib/store";
import { ActionButton, ProposalCard, LeadNotes } from "@/components/Actions";
import { AddMail, LetterPeek, SentIt, StandList } from "@/components/Stand";
import { contactsOf, handLetter, isContacted, outreachOf, standOf, underWay } from "@/lib/sales/stand";
import { SendLetter } from "@/components/Letter";
import { letterFor } from "@/lib/sales/letter";
import { clocks, letterToSend, outbox } from "@/lib/mail/outbox";
import { MailRow } from "@/components/Outbox";
import { Bar, Head, Sec } from "@/components/ui";
import { mailNote } from "@/lib/sales/markets";
import { dayOf } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "Lead" };
/** A link only when it is a web address; these come from lists and from the web. */
const Web = ({ url }: { url?: string }) => { if (!url) return <>-</>; const full = /^https?:\/\//i.test(url) ? url : `https://${url}`; try { new URL(full); } catch { return <>{url}</>; } return <a href={full} target="_blank" rel="noreferrer noopener">{url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "")}</a>; };

const when = (iso: string) => { const d = new Date(iso); return isNaN(+d) ? "" : `${dayOf(iso)}, ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`; };

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, s = load(), l = s.leads.find((x) => x.id === id);
  if (!l) notFound();
  const props = s.proposals.filter((p) => p.status === "pending" && (p.action.data as any)?.leadId === id), next = (l.outreach.length + 1) as 1 | 2 | 3;
  const hand = handLetter(s, id), sent = hand && letterFor(l, hand.detail!), v = l.verification, mails = outbox(s).filter((m) => m.leadId === id && ["waiting", "sending", "unsure", "failed"].includes(m.status)).reverse(), log = contactsOf(s, l), run = s.sales?.prospecting?.runs.find((r) => r.id === l.prospect?.runId), stand = standOf(s, l);
  return (
    <div>
      <Head title={l.companyName} actions={<><StandList id={l.id} name={l.companyName} stand={stand} /><Link className="btn alt" href={isContacted(l) ? "/leads/contacted" : "/leads"}>{isContacted(l) ? "All contacted" : "All companies"}</Link></>}>{[l.country, l.type, `found ${dayOf(l.createdAt)}`].filter(Boolean).join(", ")}</Head>
      {props.map((p) => <ProposalCard key={p.id} p={{ ...p, letter: letterToSend(s, p) }} />)}
      {mails.map((m) => <MailRow key={m.id} m={{ ...m, name: l.companyName, country: l.country, ...clocks(m.sentAt ?? m.at, l.country) }} />)}
      {hand && <div className="card pending hand"><b>Approved, for you to send</b> <span className="mute">{mailNote(l.country)}{hand.byHand?.renewed ? ` New text on ${dayOf(hand.byHand.renewed)}: read it before you send it.` : ""}</span>{sent && <SendLetter l={sent}><SentIt id={l.id} name={l.companyName} step={outreachOf(hand).step ?? 1} /></SendLetter>}{!l.email && <AddMail id={l.id} />}</div>}
      <div className="card"><b>What happened</b><ul className="todo">
        <li style={{ padding: "9px 0" }}>Found by the {l.source}{run ? `: search for ${run.arm.market}, ${run.arm.angle}` : ""}<small>{when(run?.t ?? l.createdAt)}</small></li>
        {log.map((c, i) => <li key={i} style={{ padding: "9px 0" }}>Letter {c.step} of 3: {c.unsure ? "not sure it went out" : c.back ? `came back, ${c.to} takes no mail` : c.way === "KCMAS" ? `KCMAS sent it to ${c.to ?? "them"}` : c.to ? `you sent it to ${c.to}` : "you sent it"} <LetterPeek c={c} name={l.companyName} /><small>{when(c.at)}</small>{c.answer && c.answer.kind !== "bounce" && <blockquote dir="auto" style={{ whiteSpace: "pre-line", margin: "8px 0 0" }}><b>{c.answer.kind === "no" ? "They said no" : "They answered"}, {when(c.answer.at)}{c.answer.spam ? ", in your Spam folder" : ""}</b>{c.answer.text ? `\n${c.answer.text}` : ""}</blockquote>}</li>)}
        {!log.length && <li className="mute" style={{ padding: "9px 0" }}>Nobody has written to them yet.</li>}{l.nextAction && l.status === "contacted" && !underWay(s, id) && <li className="mute" style={{ padding: "9px 0" }}>Next: KCMAS writes letter {next} on {dayOf(l.nextAction)}, if they have not answered. It waits for your yes.</li>}</ul></div>
      <div className="split">
        <div>
          <div className="card"><dl className="kv"><div><dt>Contact</dt><dd>{l.contactName ?? "-"} <span className="mute">{l.contactTitle}</span></dd></div><div><dt>E-mail</dt><dd>{l.email ? <a href={`mailto:${l.email}`}>{l.email}</a> : "-"}</dd></div><div><dt>Website</dt><dd><Web url={l.website} /></dd></div><div><dt>LinkedIn</dt><dd><Web url={l.linkedinUrl} /></dd></div>
            <div><dt>Registered company</dt><dd>{v ? (v.found ? <>{v.legalName} <span className="mute">{v.country}, {v.entityStatus}, LEI {v.lei}, name match {v.matchPct}%, {dayOf(v.checkedAt)}</span></> : <span className="warn">Not found: {v.note}</span>) : "not checked yet"}</dd></div>
            <div><dt>Their website says</dt><dd>{l.scan ? (l.scan.ok ? <>{l.scan.title ?? ""} <span className="mute">{l.scan.terms.join(", ") || "no charcoal terms"}{l.scan.emails.length ? `; ${l.scan.emails.join(", ")}` : ""}</span></> : <span className="warn">Could not be read: {l.scan.note}</span>) : "not read yet"}</dd></div>
            {l.prospect && <div><dt>Found because</dt><dd>{l.prospect.evidence} <a href={l.prospect.evidenceUrl} target="_blank" rel="noreferrer noopener">Source</a> <span className="mute">{l.prospect.seen === "confirmed" ? "their own pages confirm it" : l.prospect.seen === "not reachable" ? "the page could not be opened" : "not confirmed by the page: look yourself"}</span></dd></div>}</dl>
            <div className="row" style={{ marginTop: 16 }}>{next <= 3 && !underWay(s, id) && !["replied", "rfq", "won", "lost", "skip"].includes(l.status) && <ActionButton url={`/api/leads/${l.id}/outreach`} body={{ step: next }} label={next === 1 ? "Write the first message" : `Write message ${next} of 3`} kind="go" done="The message is on Today for your approval" />}<ActionButton url={`/api/leads/${l.id}/verify`} label="Check the company" alt done="Checked in the public registry" />{l.website && <ActionButton url={`/api/leads/${l.id}/scan`} label={l.email ? "Read their website" : "Look for their address"} alt done={l.email ? "Website read" : "Their website and contact page were read"} />}</div></div>
          <Sec title="Notes" /><LeadNotes id={l.id} notes={l.notes} />
        </div>
        <div><div className="card"><div className="row" style={{ marginTop: 0 }}><b style={{ fontSize: 30 }}>{l.score}</b><span className="mute">of 100, tier {l.tier}</span></div><Bar part={l.score / 100} tone={l.tier === "A" ? "ok" : ""} /><ul className="tight" style={{ marginTop: 14 }}>{l.reasons.map((r, i) => <li key={i}>{r}</li>)}{l.flags.map((f, i) => <li key={"f" + i} className="warn">{f}</li>)}</ul></div></div>
      </div>
    </div>
  );
}
