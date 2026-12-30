import Link from "next/link";
import { load } from "@/lib/store";
import { Table } from "@/components/Table";
import { Empty, Head, Kpi } from "@/components/ui";
import { LetterPeek, StandList } from "@/components/Stand";
import { contactsOf, isContacted, plannedMail, standOf, underWay } from "@/lib/sales/stand";
import { post } from "@/lib/mail/outbox";
import { ago, dayOf } from "@/lib/format";
import type { Lead, Store } from "@/lib/types";

export const metadata = { title: "Contacted companies" };
export const dynamic = "force-dynamic";
const answered = (l: Lead) => ["replied", "rfq", "won"].includes(l.status), closed = (l: Lead) => ["lost", "skip"].includes(l.status);
const LISTS: Record<string, { name: string; is: (l: Lead, s: Store) => boolean }> = {
  all: { name: "All", is: () => true }, wait: { name: "No answer yet", is: (l) => l.status === "contacted" }, next: { name: "Next letter this week", is: (l, s) => l.status === "contacted" && !!l.nextAction && Date.parse(l.nextAction) - Date.parse(s.today) <= 7 * 86_400_000 },
  answered: { name: "Answered", is: answered }, closed: { name: "Said no or set aside", is: closed },
};
/** What comes next, in words. */
function next(s: Store, l: Lead): string {
  if (answered(l)) return l.status === "won" ? "Customer" : "Your turn: answer them"; if (closed(l)) return "Nothing more";
  const m = plannedMail(s, l.id); if (m) return `Letter ${m.step} goes out ${dayOf(m.at)}`; if (underWay(s, l.id)) return `Letter ${l.outreach.length + 1} waits for you`; if (l.outreach.length >= 3) return "Three letters, no answer: it ends here";
  return l.nextAction ? `Letter ${l.outreach.length + 1} is written ${dayOf(l.nextAction)}` : "Nothing planned";
}
export default async function Contacted({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const q = (await searchParams).show ?? "all", show = LISTS[q] ? q : "all", s = load(), all = s.leads.filter(isContacted), n = (k: string) => all.filter((l) => LISTS[k].is(l, s)).length, box = post.box(), gone = (["sent", "spam"] as const).filter((p) => !s.sales?.inbox?.places?.includes(p)).map((p) => (p === "sent" ? "Sent" : "Spam"));
  const rows = all.filter((l) => LISTS[show].is(l, s)).map((l) => { const c = contactsOf(s, l).filter((x) => !x.back); return { l, first: c[0], last: c.at(-1), answer: [...c].reverse().find((x) => x.answer)?.answer }; }).sort((a, b) => (b.last?.at ?? "").localeCompare(a.last?.at ?? ""));
  return (
    <div>
      <Head title="Contacted companies" actions={<Link className="btn alt" href="/leads">Lead finder</Link>} how={<><p>A company is here when a letter is really out: KCMAS sent it, or you pressed I sent it. After 4 days without an answer KCMAS writes a second letter, 6 days later a third and last one. Each waits for your yes.</p><p>{box ? `Every ten minutes KCMAS looks into ${box.user}: Sent (whom you wrote to yourself), Inbox and Spam (who answered). It reads only the heads of the mails and opens only answers to our letters; it marks, moves and deletes nothing. Whoever answers gets no more letters from it.` : "KCMAS has no mailbox, so it does not see who answered. Choose it yourself in the last column."}</p></>}>Who got a letter, when, and what comes next.</Head>
      <div className="kpis"><Kpi n={n("all")} href="/leads/contacted">contacted</Kpi><Kpi n={n("wait")} href="/leads/contacted?show=wait">no answer yet</Kpi><Kpi n={n("answered")} href="/leads/contacted?show=answered" hot={all.some((l) => l.status === "replied")}>answered</Kpi><Kpi n={n("next")} href="/leads/contacted?show=next">next letter this week</Kpi></div>
      {s.sales?.inbox?.error && <p className="warn">The mailbox does not answer now ({s.sales.inbox.error}), so answers are not seen.</p>}
      {box && !s.sales?.inbox?.error && s.sales?.inbox?.places && <p className="mute">Last look into {box.user}: {ago(s.sales.inbox.at)}, folders {s.sales.inbox.places.map((p) => ({ sent: "Sent", inbox: "Inbox", spam: "Spam" })[p]).join(", ")}.{gone.length > 0 ? ` No folder ${gone.join(" and ")} was found. ${gone.includes("Sent") ? "Press I sent it for letters you send yourself." : "Look there yourself now and then."}` : ""}</p>}
      <nav className="chips" aria-label="Which companies" style={{ marginBottom: 14 }}>{Object.entries(LISTS).map(([k, v]) => <Link key={k} className="chip" scroll={false} aria-current={show === k ? "page" : undefined} href={`/leads/contacted?show=${k}`}>{v.name} <i>{n(k)}</i></Link>)}</nav>
      {rows.length ? <Table key={show} find="companies"><table>
        <thead><tr><th>Company</th><th>First letter</th><th>Last letter</th><th>Answer</th><th>What comes next</th><th>Found</th><th>Where it stands</th></tr></thead>
        <tbody>{rows.map(({ l, first, last, answer }) => <tr key={l.id}><td><Link href={`/leads/${l.id}`}>{l.companyName}</Link><div className="mute">{l.country}, {l.type}</div></td><td data-v={first ? Date.parse(first.at) : 0} style={{ whiteSpace: "nowrap" }}>{first ? dayOf(first.at) : "-"}</td>
          <td data-v={last ? Date.parse(last.at) : 0}>{last ? <>Letter {last.step} of 3, {dayOf(last.at)}<div className="mute">{last.unsure ? "not sure it went out" : last.way === "KCMAS" ? `KCMAS sent it to ${last.to ?? "them"}` : last.to ? `you sent it to ${last.to}` : "you sent it"}</div><LetterPeek c={last} name={l.companyName} /></> : "-"}</td>
          <td data-v={answer?.at ?? ""}>{answer ? <><span className={`tag ${answer.kind === "reply" ? "ok" : "high"}`}>{answer.kind === "reply" ? "answered" : "said no"}</span> <span className="mute">{dayOf(answer.at)}{answer.spam ? ", in your Spam folder" : ""}</span>{answer.text && <div className="mute" dir="auto" style={{ maxWidth: 320 }}>{answer.text.slice(0, 140)}{answer.text.length > 140 ? "…" : ""}</div>}</> : answered(l) ? <span className="tag ok">answered</span> : <span className="mute">none yet</span>}</td>
          <td data-v={l.nextAction ?? "9"}>{next(s, l)}</td><td data-v={Date.parse(l.createdAt) || 0} style={{ whiteSpace: "nowrap" }}>{dayOf(l.createdAt)}</td><td data-v={l.status}><StandList id={l.id} name={l.companyName} stand={standOf(s, l)} /></td></tr>)}</tbody>
      </table></Table> : <Empty title={show === "all" ? "Nobody yet" : "Nobody here"}>{show === "all" ? <>A company comes here when its first letter is out. <Link href="/leads">Lead finder</Link></> : <Link href="/leads/contacted">Show all</Link>}</Empty>}
    </div>
  );
}
