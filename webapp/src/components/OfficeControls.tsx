"use client";
/** Owner-triggered controls around the daily routines. They start routines, which only read, raise notices or file proposals. Nothing here approves or sends anything. */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ASK_ENTRIES, ASK_MAX } from "@/lib/office/layout";

type Row = { id: string; name: string; agent: string; what: string };
type Cfg = Record<string, { on: boolean; time: string }>;
const post = async (url: string, body: unknown) => { const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); return { status: r.status, json: await r.json().catch(() => ({})) }; };

export function RoutineButtons({ onMessage }: { onMessage: (m: string) => void }) {
  const [busy, setBusy] = useState(false), r = useRouter();
  const go = async (mode: "now" | "demo") => {
    setBusy(true); const { json } = await post("/api/routines", { mode }); setBusy(false);
    onMessage(json.error ?? json.message ?? (json.results ? `Routines ran: ${json.results.map((x: { summary: string }) => x.summary).join(" | ")}` : "Done")); r.refresh();
  };
  return (<>
    <button className="btn alt" disabled={busy} onClick={() => go("now")}>Run routines now</button>
    <button className="btn alt" disabled={busy} onClick={() => go("demo")} title="One marked demo run of each routine within about half a minute">Compressed demo clock (30 s)</button>
  </>);
}

/** Row of demo controls under the Office scene. */
export function OfficeDemoBar({ children }: { children?: React.ReactNode }) {
  const [msg, setMsg] = useState("");
  return (
    <div className="office-demo">
      <div className="row"><b>Demo controls</b>{children}<SimulateButton onMessage={setMsg} /><RoutineButtons onMessage={setMsg} /></div>
      <p className="mute" role="status">{msg || "These start routines or post a sample inquiry. They can raise notices and file proposals; approving stays on Today. The app has no user login, so use them on a local or trusted deployment."}</p>
    </div>
  );
}

export function RoutinesForm({ routines, config, lastRun }: { routines: Row[]; config: Cfg; lastRun: Record<string, string> }) {
  const [v, setV] = useState(config), [msg, setMsg] = useState(""), r = useRouter();
  return (
    <div>
      <table><thead><tr><th>On</th><th>Routine</th><th>Agent</th><th>Time (server local)</th><th>Last run</th></tr></thead><tbody>
        {routines.map((x) => (
          <tr key={x.id}>
            <td><input type="checkbox" aria-label={`${x.name} on`} checked={v[x.id].on} onChange={(e) => setV({ ...v, [x.id]: { ...v[x.id], on: e.target.checked } })} /></td>
            <td><b>{x.name}</b><br /><span className="mute">{x.what}</span></td><td>{x.agent}</td>
            <td><input type="time" aria-label={`${x.name} time`} value={v[x.id].time} onChange={(e) => setV({ ...v, [x.id]: { ...v[x.id], time: e.target.value } })} /></td>
            <td className="mute">{lastRun[x.id] ?? "not yet"}</td>
          </tr>
        ))}
      </tbody></table>
      <div className="row">
        <button className="btn" onClick={async () => { await fetch("/api/settings", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ routines: v }) }); setMsg("Schedule saved"); r.refresh(); }}>Save schedule</button>
        <RoutineButtons onMessage={setMsg} />
      </div>
      <p className="ok" role="status">{msg}</p>
    </div>
  );
}

/** Posts one built-in SAMPLE inquiry to the RFQ intake: the demo path when no WhatsApp is connected. */
export function SimulateButton({ onMessage }: { onMessage: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  return <button className="btn" disabled={busy} title="Posts a built-in sample inquiry, marked SAMPLE, to the RFQ intake" onClick={async () => { setBusy(true); const { json } = await post("/api/office/simulate", {}); setBusy(false); onMessage(json.error ?? json.message ?? "Done"); }}>Simulate an inquiry (sample)</button>;
}

interface Answer { status: "done" | "flagged" | "blocked" | "invalid"; text: string; proposals: string[]; needsApproval: boolean; link?: { href: string; label: string } }
/** The "Ask" box in the details card. The request goes to /api/office/ask, which uses the app's existing functions and guards. The Office cannot approve: a result that commits something is a proposal on Today. */
export function AskBox({ agentId }: { agentId: string }) {
  const e = ASK_ENTRIES[agentId], [text, setText] = useState(""), [busy, setBusy] = useState(false), [a, setA] = useState<Answer | null>(null);
  if (!e) return null;
  const send = async () => { setBusy(true); const { json } = await post("/api/office/ask", { agent: agentId, text }); setBusy(false); setA(json as Answer); };
  return (
    <div className="office-ask">
      <h5>Ask</h5>
      <span>{e.title}</span>
      {(e.needsText || e.placeholder) && (agentId === "rfq"
        ? <textarea aria-label={e.title} rows={3} maxLength={ASK_MAX} value={text} placeholder={e.placeholder} onChange={(x) => setText(x.target.value)} />
        : <input aria-label={e.title} maxLength={ASK_MAX} value={text} placeholder={e.placeholder} onChange={(x) => setText(x.target.value)} onKeyDown={(k) => { if (k.key === "Enter" && !busy) send(); }} />)}
      <button className="btn" disabled={busy || (e.needsText && !text.trim())} onClick={send}>{busy ? "Working" : e.button}</button>
      {a && (
        <div className={`office-answer ${a.status}`} role="status">
          <b>{a.status === "flagged" ? "Flagged" : a.status === "blocked" ? "Refused" : a.status === "invalid" ? "Not sent" : a.needsApproval ? "Proposal filed" : "Answer"}</b> {a.text}
          {a.link && <a href={a.link.href}>{a.link.label}</a>}
        </div>
      )}
    </div>
  );
}
