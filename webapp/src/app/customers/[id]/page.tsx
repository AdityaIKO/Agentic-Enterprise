import Link from "next/link";
import { load } from "@/lib/store";
import { allBuyers, summaryLines, summarise } from "@/lib/agents/customer";

export const dynamic = "force-dynamic";

export default async function Buyer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const s = load(); const b = allBuyers(s).find((x) => x.id === id);
  if (!b) return <div><h2>Buyer not found</h2><Link href="/customers">Back</Link></div>;
  const m = summaryLines(b); const summary = await summarise(b);
  return (
    <div>
      <h2>{b.name}</h2>
      <p className="lead">{summary}</p>
      <p>Stage <b>{b.stage}</b> · intent <b>{b.intent.level}</b> ({b.intent.score}) · trust {b.trust ?? "n/a"} · {b.contact ?? "no contact stored"}</p>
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
