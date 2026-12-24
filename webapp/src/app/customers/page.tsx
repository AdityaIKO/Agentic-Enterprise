import Link from "next/link";
import { load, save } from "@/lib/store";
import { allBuyers, summaryLines } from "@/lib/agents/customer";
import { ExportButtons } from "@/components/Forms2";
import { PasskeyBar, PhoneCell, LeadsBotCard } from "@/components/Contacts";
import { Table } from "@/components/Table";
import { Empty, Head } from "@/components/ui";
import { statusLine } from "@/lib/leads/conversation";
import { urgencyOf } from "@/lib/leads/interest";

export const metadata = { title: "Customers" };
export const dynamic = "force-dynamic";
const LOOK: Record<string, string> = { "very high": "fire", high: "ok", medium: "medium" }, RANK: Record<string, number> = { "very high": 4, high: 3, medium: 2, low: 1 };

export default function Customers() {
  const s = load(), had = Boolean(s.buyers && Object.keys(s.buyers).length), list = allBuyers(s), named = (t: string) => s.products.reduce((x, p) => x.replaceAll(p.id, p.name), t); if (!had) save(s);
  return (
    <div>
      <Head title="Customers" actions={<ExportButtons />} how={<><p>One profile per buyer, built from inquiries, quotes, orders and the messages you log. Interest is a score you can check: open a buyer to see the reason for every point.</p><p>WhatsApp numbers are stored encrypted and shown masked. The full number appears only after your passkey, for 5 minutes. Buyers you log in the Leads bot, or with a number on the Inquiries page, appear here.</p></>}>Every buyer, what they want, and who to answer first.</Head>
      {list.length ? <Table find="buyers"><table><thead><tr><th>Buyer</th><th>Interest</th><th>Follow-up</th><th>Wants</th><th>Volume</th><th>To</th><th>WhatsApp</th><th className="num">Orders</th></tr></thead><tbody>
        {list.map((b) => { const m = summaryLines(b), l = b.interest?.level ?? "none", u = urgencyOf(b, l); return (
          <tr key={b.id}><td><Link href={`/customers/${b.id}`}>{b.name}</Link>{b.doNotContact && <span className="tag" style={{ marginInlineStart: 6 }}>do not contact</span>}<div className="mute">{[b.code && !b.name.includes(b.code) ? b.code : "", statusLine(b).split(" · ")[0]].filter(Boolean).join(", ")}</div></td><td data-v={RANK[l] ?? 0}><span className={`tag ${LOOK[l] ?? ""}`} title={b.interest?.reasons.join("; ")}>{l}</span></td><td><span title={u.why}>{u.urgency}</span></td><td>{named(m.productIntent)}</td><td>{m.volume}</td><td>{m.destinations}</td><td><PhoneCell id={b.id} masked={b.phone?.masked} /></td><td className="num">{b.counts.orders}</td></tr>); })}
      </tbody></table></Table> : <Empty title="No buyers yet">They appear by themselves from <Link href="/inquiries">inquiries</Link> and WhatsApp.</Empty>}
      <PasskeyBar withPhone={list.filter((b) => b.phone).length} />
      <LeadsBotCard />
    </div>
  );
}
