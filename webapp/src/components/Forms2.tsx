"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { send } from "./Actions";
import { toast } from "./Shell";
import { Table } from "./Table";

export function FreightForm() {
  const [t, setT] = useState(""), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false), r = useRouter();
  return (
    <div className="card">
      <label className="field"><span>What the forwarder wrote, one route per line</span><textarea rows={4} value={t} onChange={(e) => setT(e.target.value)} placeholder={"Hamburg 40ft USD 3,450 valid until 30 Nov\nBusan 20ft USD 1,900 valid until 30 Nov"} /></label>
      <div className="row"><button className="btn go" disabled={busy || t.trim().length < 8} onClick={async () => { setBusy(true); const j = await send("/api/freight", { text: t }); setBusy(false); if (!j) return; setMsg(j.unread?.length ? `Not understood: ${j.unread.join(" | ")}. Write the port, the container and the price in dollars.` : ""); if (j.added || j.repeated) toast(`${j.added} added${j.repeated ? `, ${j.repeated} already stored today` : ""}`); if (!j.unread?.length) setT(""); r.refresh(); }}>{busy ? "Reading…" : "Add quotes"}</button></div>
      {msg && <p className="warn" role="status">{msg}</p>}
    </div>
  );
}

const LINK: Record<string, string> = { rfq: "/inquiries", quote: "/inquiries", procurement: "/suppliers", docs: "/orders", logistics: "/orders", finance: "/finance", leads: "/leads", marketing: "/marketing", content: "/content", briefing: "/" };
const DOES: Record<string, string> = { rfq: "Paste the message under Inquiries. It is read and priced for you.", quote: "Open the inquiry. The slider at the bottom says what to answer, and never goes below your floor.", procurement: "Suppliers shows who has room and how fast. The purchase order is on the order's page.", docs: "Open the order. Its documents, the invoice and the B/L check are there.", logistics: "Open the order. The vessel, its risk and where the ship is are there.", finance: "Finance shows who owes you and writes the reminders.", leads: "The Lead finder searches for new buyers and writes the first message.", marketing: "Marketing shows which channel brings real buyers.", content: "The Content studio makes the pictures and videos.", briefing: "Everything that waits for you is on this page." };
/** A question in your own words: which agent takes it, and where to go on. */
export function AskBox({ start }: { start?: string }) {
  const [t, setT] = useState(start ?? ""), [res, setRes] = useState<any>(null), [busy, setBusy] = useState(false);
  const go = async (text: string) => { if (text.trim().length < 3) return; setBusy(true); setRes(await send("/api/orchestrate", { text })); setBusy(false); };
  useEffect(() => { if (start) { setT(start); void go(start); } }, [start]);
  return (
    <div className="card">
      <form className="row" style={{ margin: 0, flexWrap: "nowrap" }} onSubmit={(e) => { e.preventDefault(); void go(t); }}><input style={{ flex: 1, minWidth: 0 }} value={t} onChange={(e) => setT(e.target.value)} aria-label="Your question" placeholder="The buyer wants 5% off, what do we do?" /><button className="btn" disabled={busy}>{busy ? "Asking…" : "Ask"}</button></form>
      {res && <div role="status" style={{ marginTop: 12 }}>{res.chosen ? <div className="row" style={{ margin: 0 }}><span>{DOES[res.chosen] ?? `The ${res.chosen} agent takes this.`}</span><a className="btn sm" href={LINK[res.chosen] ?? "/"}>Go there</a></div> : <p style={{ margin: 0 }}>{res.note ?? "No agent fits this question. Say it in another way."}</p>}
        {res.ranking?.length > 0 && <details className="more"><summary className="mute small">Why this one</summary><Table sort={false}><table><thead><tr><th>Agent</th><th className="num">Fits</th><th className="num">Free</th><th className="num">Record</th><th className="num">Score</th></tr></thead><tbody>{res.ranking.slice(0, 4).map((x: any) => <tr key={x.agent}><td>{x.agent}</td><td className="num">{x.capability}</td><td className="num">{x.availability}</td><td className="num">{x.performance}</td><td className="num"><b>{x.score}</b></td></tr>)}</tbody></table></Table></details>}</div>}
    </div>
  );
}

/** The customer data as files. */
export function ExportButtons() {
  const [busy, setBusy] = useState(false);
  return <details className="more" style={{ position: "relative", margin: 0 }}><summary className="btn alt">Export</summary><div className="card" style={{ position: "absolute", right: 0, zIndex: 5, width: 260, display: "grid", gap: 8, boxShadow: "var(--shadow)" }}><a className="btn sm alt" href="/api/customers/export?format=csv">Table (CSV)</a><a className="btn sm alt" href="/api/customers/export?format=md">Buyer files (text)</a><button className="btn sm alt" disabled={busy} onClick={async () => { setBusy(true); const j = await send("/api/customers/export"); setBusy(false); if (j) toast(`${j.files} files written to ${j.dir}`); }}>Save files on this computer</button></div></details>;
}

export function FollowUpButton({ count }: { count: number }) {
  const [busy, setBusy] = useState(false), r = useRouter();
  return <button className="btn go" disabled={!count || busy} onClick={async () => { setBusy(true); const j = await send("/api/followups"); setBusy(false); if (j) { toast(`${j.proposals} ${j.proposals === 1 ? "message is" : "messages are"} on Today for your approval`); r.refresh(); } }}>{busy ? "Writing…" : `Put ${count === 1 ? "it" : `all ${count}`} on Today`}</button>;
}
