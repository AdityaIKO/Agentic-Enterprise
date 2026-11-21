import Link from "next/link";
import { load } from "@/lib/store";
import { allBuyers, summaryLines, summarise } from "@/lib/agents/customer";
import { ContactToggle, ConversationBox } from "@/components/Contacts";
import { dealOf, statusLine, STAGE_LABEL } from "@/lib/leads/conversation";
import { urgencyOf } from "@/lib/leads/interest";

export const dynamic = "force-dynamic";

export default async function Buyer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const s = load(); const b = allBuyers(s).find((x) => x.id === id);
  if (!b) return <div><h2>Buyer not found</h2><Link href="/customers">Back</Link></div>;
  const m = summaryLines(b); const summary = await summarise(b);
  return (
    <div>
      <h2>{b.name}{b.code && !b.name.includes(b.code) ? <span className="mute"> {b.code}</span> : null}</h2>
      <p className="lead">{summary}</p>
      <p>Stage <b>{STAGE_LABEL[dealOf(b).stage]}</b> · intent <b>{b.intent.level}</b> ({b.intent.score}) · trust {b.trust ?? "n/a"} · {b.phone?.masked ?? b.contact ?? "no contact stored"}</p>
      <p className="row">{b.doNotContact ? <span>Follow-ups are stopped for this buyer.</span> : <span className="mute">The Follow-up agent may draft messages for this buyer.</span>} <ContactToggle id={b.id} stopped={Boolean(b.doNotContact)} /></p>
      <h3>Conversation</h3>
      <p>Buying interest <b>{b.interest?.level ?? "none"}</b>{b.interest?.reasons.length ? <span className="mute"> ({b.interest.reasons.join("; ")})</span> : null} · follow-up <b>{urgencyOf(b, b.interest?.level ?? "none").urgency}</b> <span className="mute">({urgencyOf(b, b.interest?.level ?? "none").why})</span></p>
      <p><b>{statusLine(b)}</b> <span className="mute">· stage {STAGE_LABEL[dealOf(b).stage]} because {dealOf(b).why}</span></p>
      <ConversationBox id={b.id} />
      <table><tbody>{[...(b.thread ?? [])].reverse().slice(0, 20).map((m, i) => <tr key={i}><td className="mute" style={{ whiteSpace: "nowrap" }}>{m.t.slice(0, 16).replace("T", " ")}</td><td><b>{m.from === "buyer" ? "Buyer" : "You"}</b></td><td dir="auto" style={{ whiteSpace: "pre-wrap" }}>{m.text}</td></tr>)}
        {!b.thread?.length && <tr><td className="mute">No messages logged yet. Paste the buyer's messages and what you sent above, or use the Leads bot.</td></tr>}</tbody></table>
      <h3>Buyer-level intent: why</h3>
      <ul className="tight">{b.intent.reasons.map((r, i) => <li key={i}>{r}</li>)}{!b.intent.reasons.length && <li className="mute">no signals yet</li>}</ul>
      <h3>Product intent</h3>
      <table><tbody><tr><td>Products and grades</td><td>{m.productIntent}</td></tr><tr><td>Volume</td><td>{m.volume}</td></tr><tr><td>Destinations</td><td>{m.destinations}</td></tr><tr><td>Terms</td><td>{m.terms}</td></tr><tr><td>Price</td><td>{m.price}</td></tr><tr><td>Languages / channels</td><td>{b.languages.join(", ") || "n/a"} / {b.channels.join(", ") || "n/a"}</td></tr></tbody></table>
      {b.flags.length > 0 && <><h3>Flags</h3><ul className="tight">{b.flags.map((f, i) => <li key={i} className="warn">{f}</li>)}</ul></>}
      <h3>Timeline</h3>
      <table><tbody>{[...b.timeline].reverse().map((e, i) => <tr key={i}><td className="mute">{e.t.slice(0, 16).replace("T", " ")}</td><td>{e.type}</td><td>{e.note}</td><td className="mute">{e.ref}</td></tr>)}</tbody></table>
      <p><Link href="/customers">Back to customers</Link></p>
    </div>
  );
}
