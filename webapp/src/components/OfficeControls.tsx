"use client";
/** Owner-triggered controls around the daily routines. They start routines, which only read, raise notices or file proposals. Nothing here approves or sends anything. */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ASK_ENTRIES, ASK_MAX } from "@/lib/office/layout";
import { send as sendChange } from "./Actions";
import { toast } from "./Shell";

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
    <button className="btn alt" disabled={busy} onClick={() => go("demo")} title="One marked demo run of each routine within about half a minute">A whole day in 30 seconds</button>
  </>);
}

/** Row of demo controls under the Office scene. */
export function OfficeDemoBar({ children }: { children?: React.ReactNode }) {
  const [msg, setMsg] = useState("");
  return (
    <div className="office-demo">
      <div className="row"><b>Try it</b>{children}<SimulateButton onMessage={setMsg} /><RoutineButtons onMessage={setMsg} /></div>
      <p className="mute" role="status">{msg || "These start routines or post a sample inquiry. They can raise notices and file proposals; approving stays on Today."}</p>
    </div>
  );
}

export function RoutinesForm({ routines, config, lastRun }: { routines: Row[]; config: Cfg; lastRun: Record<string, string> }) {
  const [v, setV] = useState(config), [msg, setMsg] = useState(""), r = useRouter();
  return (
    <div className="card">
      {routines.map((x) => (
        <div key={x.id} className="switch" style={{ cursor: "default" }}><span>{x.name}<small>{x.what} Last run: {lastRun[x.id] ?? "not yet"}.</small></span>
          <input type="time" className="time" aria-label={`Time of ${x.name}`} value={v[x.id].time} onChange={(e) => setV({ ...v, [x.id]: { ...v[x.id], time: e.target.value } })} />
          <input type="checkbox" role="switch" aria-label={`${x.name} on`} checked={v[x.id].on} onChange={(e) => setV({ ...v, [x.id]: { ...v[x.id], on: e.target.checked } })} /></div>))}
      <div className="row">
        <button className="btn" onClick={async () => { if (await sendChange("/api/settings", { routines: v }, "PATCH")) { toast("Times saved"); r.refresh(); } }}>Save times</button>
        <RoutineButtons onMessage={setMsg} />
      </div>
      <p className="ok" role="status">{msg}</p>
    </div>
  );
}

/** Posts one built-in SAMPLE inquiry to the RFQ intake: the demo path when no WhatsApp is connected. */
export function SimulateButton({ onMessage }: { onMessage: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  return <button className="btn" disabled={busy} title="Posts a built-in sample inquiry, marked SAMPLE, to the RFQ intake" onClick={async () => { setBusy(true); const { json } = await post("/api/office/simulate", {}); setBusy(false); onMessage(json.error ?? json.message ?? "Done"); }}>Send a sample inquiry</button>;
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
