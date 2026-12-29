import Link from "next/link";
import { notFound } from "next/navigation";
import { load } from "@/lib/store";
import { ActionButton, ProposalCard, LeadStatusForm } from "@/components/Actions";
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

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, s = load(), l = s.leads.find((x) => x.id === id);
  if (!l) notFound();
  const props = s.proposals.filter((p) => p.status === "pending" && (p.action.data as any)?.leadId === id), next = (l.outreach.length + 1) as 1 | 2 | 3;
  const last = s.proposals.filter((p) => p.status === "approved" && p.action.type === "send_outreach" && (p.action.data as { leadId?: string }).leadId === id && p.detail).sort((a, b) => (b.decidedAt ?? "").localeCompare(a.decidedAt ?? ""))[0], mails = outbox(s).filter((m) => m.leadId === id && m.status !== "stopped").reverse(), v = l.verification, sent = last && letterFor(l, last.detail!);
  return (
    <div>
      <Head title={l.companyName}>{[l.country, l.type, l.source].filter(Boolean).join(", ")}</Head>
      {props.map((p) => <ProposalCard key={p.id} p={{ ...p, letter: letterToSend(s, p) }} />)}
      {mails.map((m) => <MailRow key={m.id} m={{ ...m, name: l.companyName, country: l.country, ...clocks(m.sentAt ?? m.at, l.country) }} />)}
      {last && !mails.some((m) => m.proposalId === last.id) && <div className="card pending"><b>Approved, for you to send</b> <span className="mute">{mailNote(l.country)}</span>{sent && <SendLetter l={sent} />}</div>}
      <div className="split">
        <div>
          <div className="card"><dl className="kv"><div><dt>Contact</dt><dd>{l.contactName ?? "-"} <span className="mute">{l.contactTitle}</span></dd></div><div><dt>E-mail</dt><dd>{l.email ? <a href={`mailto:${l.email}`}>{l.email}</a> : "-"}</dd></div><div><dt>Website</dt><dd><Web url={l.website} /></dd></div><div><dt>LinkedIn</dt><dd><Web url={l.linkedinUrl} /></dd></div>
            <div><dt>Registered company</dt><dd>{v ? (v.found ? <>{v.legalName} <span className="mute">{v.country}, {v.entityStatus}, LEI {v.lei}, name match {v.matchPct}%, {dayOf(v.checkedAt)}</span></> : <span className="warn">Not found: {v.note}</span>) : "not checked yet"}</dd></div>
            <div><dt>Their website says</dt><dd>{l.scan ? (l.scan.ok ? <>{l.scan.title ?? ""} <span className="mute">{l.scan.terms.join(", ") || "no charcoal terms"}{l.scan.emails.length ? `; ${l.scan.emails.join(", ")}` : ""}</span></> : <span className="warn">Could not be read: {l.scan.note}</span>) : "not read yet"}</dd></div>
            {l.prospect && <div><dt>Found because</dt><dd>{l.prospect.evidence} <a href={l.prospect.evidenceUrl} target="_blank" rel="noreferrer noopener">Source</a> <span className="mute">{l.prospect.seen === "confirmed" ? "their own pages confirm it" : l.prospect.seen === "not reachable" ? "the page could not be opened" : "not confirmed by the page: look yourself"}</span></dd></div>}</dl>
            <div className="row" style={{ marginTop: 16 }}>{next <= 3 && <ActionButton url={`/api/leads/${l.id}/outreach`} body={{ step: next }} label={next === 1 ? "Write the first message" : `Write message ${next} of 3`} kind="go" done="The message is on Today for your approval" />}<ActionButton url={`/api/leads/${l.id}/verify`} label="Check the company" alt done="Checked in the public registry" />{l.website && <ActionButton url={`/api/leads/${l.id}/scan`} label="Read their website" alt done="Website read" />}</div>
            {l.outreach.length > 0 && <p className="mute" style={{ margin: 0 }}>Sent: {l.outreach.map((o) => `message ${o.step} on ${dayOf(o.at)}`).join(", ")}. {l.nextAction ? `Next on ${dayOf(l.nextAction)}.` : ""}</p>}</div>
          <Sec title="Status and notes" /><LeadStatusForm id={l.id} status={l.status} notes={l.notes} />
        </div>
        <div><div className="card"><div className="row" style={{ marginTop: 0 }}><b style={{ fontSize: 30 }}>{l.score}</b><span className="mute">of 100, tier {l.tier}</span></div><Bar part={l.score / 100} tone={l.tier === "A" ? "ok" : ""} /><ul className="tight" style={{ marginTop: 14 }}>{l.reasons.map((r, i) => <li key={i}>{r}</li>)}{l.flags.map((f, i) => <li key={"f" + i} className="warn">{f}</li>)}</ul></div></div>
      </div>
      <p><Link href="/leads">All companies</Link></p>
    </div>
  );
}
