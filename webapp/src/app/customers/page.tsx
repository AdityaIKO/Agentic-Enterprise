import Link from "next/link";
import { load, save } from "@/lib/store";
import { allBuyers, summaryLines } from "@/lib/agents/customer";
import { ExportButtons } from "@/components/Forms2";
import { PasskeyBar, PhoneCell, LeadsBotCard } from "@/components/Contacts";
import { statusLine } from "@/lib/leads/conversation";
import { urgencyOf } from "@/lib/leads/interest";

export const dynamic = "force-dynamic";

export default function Customers() {
  const s = load(); const had = Boolean(s.buyers && Object.keys(s.buyers).length); const list = allBuyers(s); if (!had) save(s);
  const tag = (l: string) => (l === "very high" || l === "high" ? "high" : l === "medium" ? "medium" : "low");
  return (
    <div>
      <h2>Customers</h2>
      <p className="lead">The Customer memory agent keeps one profile per buyer, built from inquiries, quotes and orders. Intent is a transparent score: every point shows its reason. WhatsApp numbers are stored encrypted and shown masked; the full number appears only after your passkey, for 5 minutes. Buyers you log in the Leads bot (Telegram), or with a number on the Inquiries page, appear here.</p>
      <LeadsBotCard />
      <PasskeyBar withPhone={list.filter((b) => b.phone).length} />
      <ExportButtons />
      <table><thead><tr><th>Buyer</th><th>WhatsApp</th><th>Interest</th><th>Follow-up</th><th>Now</th><th>Product intent</th><th>Volume</th><th>Destinations</th><th>Price signal</th><th>Seen</th></tr></thead><tbody>
        {list.map((b) => { const m = summaryLines(b); return (
          <tr key={b.id}><td><Link href={`/customers/${b.id}`}>{b.name}</Link>{b.code && !b.name.includes(b.code) ? <span className="mute"> {b.code}</span> : null}{b.doNotContact ? <span className="mute"> (no follow-ups)</span> : null}</td><td><PhoneCell id={b.id} masked={b.phone?.masked} /></td><td><span className={"tag " + tag(b.interest?.level ?? "none")} title={b.interest?.reasons.join("; ")}>{b.interest?.level ?? "none"}</span></td><td>{(() => { const u = urgencyOf(b, b.interest?.level ?? "none"); return <span title={u.why}>{u.urgency}</span>; })()}</td><td className="mute">{statusLine(b).split(" · ").slice(0, 2).join(" · ")}</td><td>{m.productIntent}</td><td>{m.volume}</td><td>{m.destinations}</td><td className="mute">{m.price}</td><td className="mute">{b.counts.inquiries} inq, {b.counts.orders} ord</td></tr>); })}
        {!list.length && <tr><td className="mute" colSpan={9}>No buyers yet. Paste an inquiry or receive one from WhatsApp.</td></tr>}
      </tbody></table>
    </div>
  );
}
