import Link from "next/link";
import { load } from "@/lib/store";
import { allBuyers, summaryLines, summarise } from "@/lib/agents/customer";
import { ContactToggle, ConversationBox } from "@/components/Contacts";
import { Head, Sec } from "@/components/ui";
import { dealOf, statusLine, STAGE_LABEL } from "@/lib/leads/conversation";
import { urgencyOf } from "@/lib/leads/interest";
import { when } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "Customer" };

export default async function Buyer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, s = load(), b = allBuyers(s).find((x) => x.id === id);
  if (!b) return <div><Head title="Buyer not found">This profile may have been merged with another one.</Head><Link href="/customers">All customers</Link></div>;
  const named = (t: string) => s.products.reduce((x, p) => x.replaceAll(p.id, p.name), t), m = summaryLines(b), summary = await summarise(b), level = b.interest?.level ?? "none", u = urgencyOf(b, level), deal = dealOf(b), talk = b.thread ?? [];
  return (
    <div>
      <Head title={b.name} actions={<ContactToggle id={b.id} stopped={Boolean(b.doNotContact)} />}>{[b.code && !b.name.includes(b.code) ? b.code : "", b.phone?.masked ?? b.contact ?? ""].filter(Boolean).join(", ")}{b.doNotContact ? " Nobody writes to this buyer." : ""}</Head>
      <div className="split">
        <div>
          <p>{named(summary)}</p>
          <Sec title="Conversation" /><p className="mute">{statusLine(b)}</p>
          {talk.length ? <div className="talk" style={{ maxHeight: 460, overflow: "auto", padding: 2 }}>{talk.slice(-30).map((x, i) => <div key={i} className={x.from === "buyer" ? "" : "me"} dir="auto">{x.text}<time>{when(x.t)}</time></div>)}</div> : <p className="mute">No messages yet. Paste what the buyer wrote and what you sent, or use the Leads bot.</p>}
          <ConversationBox id={b.id} />
        </div>
        <div>
          <div className="card"><dl className="kv" style={{ gridTemplateColumns: "1fr" }}>
            <div><dt>Stage</dt><dd>{STAGE_LABEL[deal.stage]} <span className="mute">{deal.why}</span></dd></div><div><dt>Buying interest</dt><dd><span className={`tag ${level === "very high" ? "fire" : level === "high" ? "ok" : level === "medium" ? "medium" : ""}`}>{level}</span></dd></div><div><dt>Follow-up</dt><dd>{u.urgency} <span className="mute">{u.why}</span></dd></div>
            <div><dt>Wants</dt><dd>{named(m.productIntent)}</dd></div><div><dt>Volume</dt><dd>{m.volume}</dd></div><div><dt>To</dt><dd>{m.destinations}</dd></div><div><dt>Terms</dt><dd>{m.terms}</dd></div><div><dt>Price</dt><dd>{m.price}</dd></div><div><dt>Languages, channels</dt><dd>{b.languages.join(", ") || "not known"}; {b.channels.join(", ") || "not known"}</dd></div></dl></div>
          {b.flags.length > 0 && <div className="card"><b>Look out</b><ul className="tight">{b.flags.map((f, i) => <li key={i} className="warn">{f}</li>)}</ul></div>}
          <details className="more"><summary>Why this score ({b.intent.level}, {b.intent.score})</summary><ul className="tight">{[...(b.interest?.reasons ?? []), ...b.intent.reasons].map((r, i) => <li key={i}>{r}</li>)}{!b.intent.reasons.length && <li className="mute">No signals yet</li>}</ul><p className="mute">Trust in this source: {b.trust ?? "not known"}</p></details>
          <details className="more"><summary>History ({b.timeline.length})</summary><ul className="todo">{[...b.timeline].reverse().map((e, i) => <li key={i} style={{ padding: "9px 0" }}>{e.note}<small>{e.type}{e.ref ? `, ${e.ref}` : ""}, {when(e.t)}</small></li>)}</ul></details>
        </div>
      </div>
      <p><Link href="/customers">All customers</Link></p>
    </div>
  );
}
