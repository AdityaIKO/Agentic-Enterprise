import Link from "next/link";
import { load, save } from "@/lib/store";
import { allBuyers, summaryLines } from "@/lib/agents/customer";
import { ExportButtons } from "@/components/Forms2";

export const dynamic = "force-dynamic";

export default function Customers() {
  const s = load(); const had = Boolean(s.buyers && Object.keys(s.buyers).length); const list = allBuyers(s); if (!had) save(s);
  const tag = (l: string) => (l === "hot" ? "high" : l === "warm" ? "medium" : "low");
  return (
    <div>
      <h2>Customers</h2>
      <p className="lead">The Customer memory agent keeps one profile per buyer, built from inquiries, quotes and orders. Intent is a transparent score: every point shows its reason. Phone numbers are stored masked.</p>
      <ExportButtons />
      <table><thead><tr><th>Buyer</th><th>Intent</th><th>Stage</th><th>Product intent</th><th>Volume</th><th>Destinations</th><th>Price signal</th><th>Seen</th></tr></thead><tbody>
        {list.map((b) => { const m = summaryLines(b); return (
          <tr key={b.id}><td><Link href={`/customers/${b.id}`}>{b.name}</Link></td><td><span className={"tag " + tag(b.intent.level)}>{b.intent.level} {b.intent.score}</span></td><td>{b.stage}</td><td>{m.productIntent}</td><td>{m.volume}</td><td>{m.destinations}</td><td className="mute">{m.price}</td><td className="mute">{b.counts.inquiries} inq, {b.counts.orders} ord</td></tr>); })}
        {!list.length && <tr><td className="mute" colSpan={8}>No buyers yet. Paste an inquiry or receive one from WhatsApp.</td></tr>}
      </tbody></table>
    </div>
  );
}
