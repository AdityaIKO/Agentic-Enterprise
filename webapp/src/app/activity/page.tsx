import { load } from "@/lib/store";
import { HANDLERS } from "@/lib/agents/bus";
import { Table } from "@/components/Table";
import { Empty, Head } from "@/components/ui";
import { when } from "@/lib/format";

export const metadata = { title: "Activity" };
export const dynamic = "force-dynamic";
const plain = (t: string) => t.replace(/[._]/g, " ");

export default function Activity() {
  const s = load(), ev = [...(s.events ?? [])].reverse().slice(0, 150);
  return (
    <div>
      <Head title="Activity" how={<><p>When something happens, it is recorded, and every agent that follows it reacts: it may update what it knows or raise a notice for you. None of this commits the business. Commitments are decisions you make on Today.</p><p>{HANDLERS.map((h) => <span key={h.agent} style={{ display: "block" }}><b>{h.agent}</b> follows {h.on.map(plain).join(", ")}</span>)}</p></>}>What happened, and which agent reacted.</Head>
      {ev.length ? <Table find="activity"><table><thead><tr><th>What</th><th>When</th><th>From</th><th>Reacted</th><th>Told you</th></tr></thead><tbody>{ev.map((e) => <tr key={e.id}><td>{plain(e.type)}</td><td data-v={e.t}>{when(e.t)}</td><td>{e.source}</td><td className="mute">{e.handledBy.join(", ") || "-"}</td><td>{e.notices.join(" ") || <span className="mute">-</span>}</td></tr>)}</tbody></table></Table> : <Empty title="Nothing yet">Add an inquiry or a freight quote and you will see the agents react here.</Empty>}
    </div>
  );
}
