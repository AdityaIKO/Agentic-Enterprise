import Link from "next/link";
import { load } from "@/lib/store";
import { RfqForm } from "@/components/Actions";
import { CATEGORY_LABEL } from "@/lib/agents/rfq";
import { buyerOf } from "@/lib/agents/customer";

export const dynamic = "force-dynamic";

export default function Inquiries() {
  const s = load(); const B = s.buyers ?? {};
  const lead = (i: (typeof s.inquiries)[number]) => { const b = buyerOf({ buyers: B }, i); return [b?.code, i.source?.from].filter(Boolean).join(" · ") || "-"; };
  return (
    <div>
      <h2>Inquiries: RFQ agent</h2>
      <p className="lead">Paste a buyer's message. The agent extracts product and grade, quantity, destination, terms, target price and deadline; checks the MOQ; prices it with your list price and markup rule; and drafts the reply for you to approve. With the buyer's WhatsApp number, a later message from a known buyer that asks for nothing new is logged as a reply, which keeps Follow-ups from chasing them. You can also send buyer messages to the Telegram bot with /lead.</p>
      <RfqForm />
      <h3>Previous inquiries</h3>
      <table>
        <thead><tr><th>ID</th><th>Lead</th><th>Buyer</th><th>Product</th><th className="num">Qty (t)</th><th>To</th><th>Status</th></tr></thead>
        <tbody>
          {s.inquiries.map((i) => (
            <tr key={i.id}><td><Link href={`/inquiries/${i.id}`}>{i.id}</Link></td><td className="mute">{lead(i)}</td><td>{i.parsed.buyerName ?? "-"}</td><td>{i.parsed.category ? CATEGORY_LABEL[i.parsed.category] : "?"}</td><td className="num">{i.parsed.qtyT ?? "?"}</td><td>{i.parsed.destination ?? i.parsed.country ?? "?"}</td><td>{i.clarify?.needed ? <span className="tag high">needs clarification</span> : i.status}</td></tr>
          ))}
          {!s.inquiries.length && <tr><td colSpan={7} className="mute">None yet.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
