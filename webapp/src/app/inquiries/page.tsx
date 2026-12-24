import Link from "next/link";
import { load } from "@/lib/store";
import { RfqForm } from "@/components/Actions";
import { Table } from "@/components/Table";
import { Empty, Head, Sec } from "@/components/ui";
import { CATEGORY_LABEL } from "@/lib/agents/rfq";
import { buyerOf } from "@/lib/agents/customer";
import { dayOf } from "@/lib/format";

export const metadata = { title: "Inquiries" };
export const dynamic = "force-dynamic";
const LOOK: Record<string, string> = { new: "medium", quoted: "", won: "ok", lost: "" };

export default function Inquiries() {
  const s = load(), B = s.buyers ?? {}, code = (i: (typeof s.inquiries)[number]) => buyerOf({ buyers: B }, i)?.code ?? "";
  return (
    <div>
      <Head title="Inquiries" how={<><p>The agent reads product and grade, quantity, destination, terms, target price and deadline. It checks the minimum order, prices it with your list price and markup rule, and writes the reply for you to approve.</p><p>With the buyer&apos;s WhatsApp number, a later message that asks for nothing new counts as a reply, so nobody chases a buyer who already answered. You can also send messages to the Leads bot in Telegram with /lead.</p></>}>Paste what a buyer wrote. You get the facts, the price and a reply ready to approve.</Head>
      <RfqForm />
      <Sec title="All inquiries" />
      {s.inquiries.length ? <Table find="inquiries"><table>
        <thead><tr><th>Buyer</th><th>Product</th><th className="num">Tons</th><th>To</th><th>Came</th><th>Status</th></tr></thead>
        <tbody>{s.inquiries.map((i) => <tr key={i.id}><td><Link href={`/inquiries/${i.id}`}>{i.parsed.buyerName ?? "Unknown buyer"}</Link><div className="mute">{[i.id, code(i), i.source?.from].filter(Boolean).join(", ")}</div></td><td>{i.parsed.category ? CATEGORY_LABEL[i.parsed.category] : "?"}</td><td className="num">{i.parsed.qtyT ?? "?"}</td><td>{i.parsed.destination ?? i.parsed.country ?? "?"}</td><td data-v={i.createdAt}>{dayOf(i.createdAt)}</td><td>{i.clarify?.needed ? <span className="tag high">needs an answer from the buyer</span> : <span className={`tag ${LOOK[i.status] ?? ""}`}>{i.status}</span>}</td></tr>)}</tbody>
      </table></Table> : <Empty title="No inquiries yet">Paste the first message above, or press &ldquo;Try an example&rdquo; to see what happens.</Empty>}
    </div>
  );
}
