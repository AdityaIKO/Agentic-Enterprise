import { load } from "@/lib/store";
import { watchNotes, type LiveNote } from "@/lib/market/watch";
import { dueNotes, EVERY } from "@/lib/market/check";
import { planOn } from "@/lib/ai/plan";
import { ActionButton } from "@/components/Actions";
import { MARK } from "@/components/Watch";
import { Head, Sec } from "@/components/ui";
import { dayOf } from "@/lib/format";

export const metadata = { title: "Market watch" };
export const dynamic = "force-dynamic";

export default function Market() {
  const s = load(), all = watchNotes(s), on = all.filter((n) => !n.off), plan = planOn(), busy = (n: LiveNote) => { const o = s.orders.filter((x) => !["shipped", "closed"].includes(x.status) && n.countries.includes(x.country)).length, i = s.inquiries.filter((x) => x.status === "new" && !!x.parsed.country && n.countries.includes(x.parsed.country)).length; return [o ? `${o} open ${o === 1 ? "order" : "orders"}` : "", i ? `${i} open ${i === 1 ? "inquiry" : "inquiries"}` : ""].filter(Boolean).join(" and "); };
  const Note = ({ n }: { n: LiveNote }) => <article className="card" id={n.id} style={n.expired ? { opacity: 0.7 } : undefined}>
    <div className="row" style={{ marginTop: 0 }}><span className={`tag ${n.expired ? "" : MARK[n.effect].cls}`}>{n.expired ? "Out of date" : MARK[n.effect].label}</span><b style={{ fontSize: 17 }}>{n.title}</b></div>
    <p>{n.text}</p><p><b>What to do:</b> {n.advice}</p>{busy(n) && !n.expired && n.effect !== "know" && <p className="warn">Touches {busy(n)} of yours.</p>}
    {n.found && <div className="card pending"><b>{n.found.verdict === "ended" ? "This seems to be over" : "There is news"}</b> <span className="mute">found {dayOf(n.found.at)}</span><p>{n.found.text}</p>{n.found.advice && <p><b>What to do:</b> {n.found.advice}</p>}<p className="small"><a href={n.found.source} target="_blank" rel="noreferrer noopener">Read the source</a></p>
      <div className="row"><ActionButton url="/api/market" body={{ id: n.id, act: "take" }} label={n.found.verdict === "ended" ? "Yes, switch it off" : "Use the new text"} kind="go" done="Market watch is up to date" /><ActionButton url="/api/market" body={{ id: n.id, act: "keep" }} label="Keep the old one" alt done="Kept" /></div></div>}
    <p className="mute small">{n.expired ? `Good until ${dayOf(n.until)}: it has no effect until it is checked again.` : `Checked ${dayOf(n.checked)}${n.by === "check" ? " by the weekly check" : n.by === "owner" ? " by you" : ""}, counts until ${dayOf(n.until)}.`} Sources: {n.sources.map((x, i) => <span key={x.url}>{i ? ", " : ""}<a href={x.url} target="_blank" rel="noreferrer noopener">{x.label}</a></span>)}</p>
    <div className="row">{n.expired && <ActionButton url="/api/market" body={{ id: n.id, act: "keep" }} label="I checked: still true" kind="sm" done="It counts again" />}<ActionButton url="/api/market" body={{ id: n.id, act: "off" }} label="Switch off" kind="sm" alt done="Switched off" /></div>
  </article>;
  const block = (title: string, xs: LiveNote[]) => xs.length > 0 && <><Sec title={title} />{xs.map((n) => <Note key={n.id} n={n} />)}</>;
  return (
    <div>
      <Head title="Market watch" actions={plan ? <ActionButton url="/api/market" body={{ act: "check" }} label="Check the sea routes now" alt done={(j) => (j.error ? `Not checked: ${j.error}` : `${j.same} still true, ${j.found} with news`)} /> : undefined}
        how={<p>Each note has a source, the day it was checked and a last day. After that day it stops counting. While it counts, it warns you on inquiries, orders, quotes and reply drafts for its countries, and the nightly search looks for buyers elsewhere first when a market cannot be reached. {plan ? `The notes on sea routes run out after two weeks; KCMAS then checks them with one web search at night, at most once in ${EVERY} days (${dueNotes(s).length || "none"} due now). What still holds is extended. News waits here for your decision.` : "Without your AI plan nobody checks them for you: open the sources and press the button on the note."} This is information from public pages, not legal advice.</p>}>What changes outside, and what it means for a sale today.</Head>
      {s.market?.lastError && <p className="warn">The last check did not work: {s.market.lastError}</p>}
      {block("Sea routes", on.filter((n) => n.moving))}{block("Rules and seasons", on.filter((n) => !n.moving))}
      {all.length > on.length && <details className="more"><summary>Switched off ({all.length - on.length})</summary>{all.filter((n) => n.off).map((n) => <div className="row" key={n.id}><span>{n.title}</span><ActionButton url="/api/market" body={{ id: n.id, act: "on" }} label="Switch on" kind="sm" alt done="Switched on" /></div>)}</details>}
    </div>
  );
}
