import { load, auditIntact } from "@/lib/store";
import { Table } from "@/components/Table";
import { Head } from "@/components/ui";
import { when } from "@/lib/format";

export const metadata = { title: "Audit log" };
export const dynamic = "force-dynamic";

export default function Audit() {
  const s = load(), ok = auditIntact(s);
  return (
    <div>
      <Head title="Audit log" how={<p>Every entry carries a fingerprint of the one before it. Changing or removing an old entry breaks the chain, and this page says so.</p>}>Every action and every approval, in order. <span className={"tag " + (ok ? "ok" : "high")}>{ok ? "Nothing was changed" : "The chain is broken: someone changed the history"}</span></Head>
      <Table find="the last 300 entries"><table><thead><tr><th>What</th><th>When</th><th>Who</th><th>Detail</th><th>Fingerprint</th></tr></thead><tbody>{[...s.audit].reverse().slice(0, 300).map((a) => <tr key={a.hash}><td>{a.event.replace(/[._]/g, " ")}</td><td data-v={a.t} className="nowrap">{when(a.t)}</td><td>{a.actor}</td><td style={{ overflowWrap: "anywhere" }}>{a.detail}</td><td className="mute small">{a.hash.slice(0, 10)}</td></tr>)}</tbody></table></Table>
    </div>
  );
}
