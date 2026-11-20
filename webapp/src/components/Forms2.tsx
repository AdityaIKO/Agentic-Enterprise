"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function FreightForm() {
  const [t, setT] = useState(""); const [msg, setMsg] = useState(""); const r = useRouter();
  return (
    <div>
      <textarea rows={4} style={{ width: "100%" }} value={t} onChange={(e) => setT(e.target.value)} placeholder={"Paste the forwarder's message, one lane per line:\nHamburg 40ft USD 3,450 valid until 30 Nov\nBusan 20ft USD 1,900 valid until 30 Nov"} />
      <p><button className="btn" onClick={async () => { const res = await fetch("/api/freight", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: t }) }); const j = await res.json(); setMsg(res.ok ? `Added ${j.added} quote(s) (${j.byRules} read by rules, ${j.byModel} by the model).${j.repeated ? ` ${j.repeated} already stored today.` : ""}${j.unread?.length ? ` Not understood: ${j.unread.join(" | ")}` : ""}` : j.error); if (res.ok) { if (!j.unread?.length) setT(""); r.refresh(); } }}>Add quotes</button> <span className="mute">{msg}</span></p>
    </div>
  );
}

const LINK: Record<string, string> = { rfq: "/inquiries", quote: "/inquiries", procurement: "/suppliers", docs: "/orders", logistics: "/orders", finance: "/finance", leads: "/leads", marketing: "/marketing", content: "/content", briefing: "/" };
export function OrchestratorBox() {
  const [t, setT] = useState(""); const [res, setRes] = useState<any>(null);
  return (
    <div>
      <input style={{ width: "70%" }} value={t} onChange={(e) => setT(e.target.value)} placeholder="Ask in your own words, e.g. 'the buyer wants 5% off, what do we do?'" />{" "}
      <button className="btn" onClick={async () => { const r = await fetch("/api/orchestrate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: t }) }); setRes(await r.json()); }}>Who handles this?</button>
      {res?.ranking && (
        <div>
          <p>{res.chosen ? <>Routed to the <b>{res.chosen}</b> agent. <a href={LINK[res.chosen] ?? "/"}>Open it</a>. It can only propose; you approve.</> : res.note}</p>
          <table><thead><tr><th>Agent</th><th>Capability</th><th>Availability</th><th>Track record</th><th>Score</th></tr></thead><tbody>{res.ranking.slice(0, 4).map((x: any) => <tr key={x.agent}><td>{x.agent}</td><td>{x.capability}</td><td>{x.availability}</td><td>{x.performance}</td><td><b>{x.score}</b></td></tr>)}</tbody></table>
        </div>
      )}
    </div>
  );
}

export function ExportButtons() {
  const [msg, setMsg] = useState("");
  return (
    <p>
      <a className="btn alt" href="/api/customers/export?format=csv">Download CSV</a>{" "}
      <a className="btn alt" href="/api/customers/export?format=md">Download dossiers (Markdown)</a>{" "}
      <button className="btn" onClick={async () => { const r = await fetch("/api/customers/export", { method: "POST" }); const j = await r.json(); setMsg(`Wrote ${j.files} files to ${j.dir}`); }}>Write files on the server</button> <span className="mute">{msg}</span>
    </p>
  );
}

export function FollowUpButton({ count }: { count: number }) {
  const [msg, setMsg] = useState("");
  return (
    <p>
      <button className="btn" disabled={!count} onClick={async () => { const r = await fetch("/api/followups", { method: "POST" }); const j = await r.json(); setMsg(`${j.proposals} draft(s) sent to Today for your approval.`); }}>Draft follow-ups for approval</button> <span className="mute">{msg}</span>
    </p>
  );
}
