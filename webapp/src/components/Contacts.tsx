"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";

/** Full numbers live only in this tab's memory, for 5 minutes after the passkey; then every cell goes back to the mask. */
let shown: Record<string, string> = {}; let until = 0; const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => { subs.add(f); return () => subs.delete(f); };
const snap = () => shown, empty: Record<string, string> = {}, none = () => empty;      // the server knows no numbers
function show(n: Record<string, string>, seconds: number) { shown = n; until = Date.now() + seconds * 1000; emit(); setTimeout(() => { if (Date.now() >= until) { shown = {}; emit(); } }, seconds * 1000 + 50); }
function hide() { shown = {}; until = 0; emit(); }

export function PhoneCell({ id, masked }: { id: string; masked?: string }) {
  const n = useSyncExternalStore(subscribe, snap, none);
  if (!masked) return <span className="mute">-</span>;
  return n[id] ? <b>{n[id]}</b> : <span>{masked}</span>;
}

export function PasskeyBar({ withPhone }: { withPhone: number }) {
  const [state, setState] = useState<{ passkeySet: boolean; locked: boolean } | null>(null);
  const [p, setP] = useState(""); const [cur, setCur] = useState(""); const [msg, setMsg] = useState(""); const [changing, setChanging] = useState(false); const [left, setLeft] = useState(0);
  const n = useSyncExternalStore(subscribe, snap, none); const open = Object.keys(n).length > 0;
  useEffect(() => { fetch("/api/contacts").then((r) => r.json()).then(setState).catch(() => undefined); }, []);
  useEffect(() => { if (!open) return; const t = setInterval(() => setLeft(Math.max(0, Math.round((until - Date.now()) / 1000))), 1000); setLeft(Math.round((until - Date.now()) / 1000)); return () => clearInterval(t); }, [open]);
  const post = async (body: unknown) => { const r = await fetch("/api/contacts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); return { ok: r.ok, j: await r.json().catch(() => ({})) }; };
  if (!state) return null;
  if (!state.passkeySet || changing) return (
    <p className="row">
      {changing && <input type="password" placeholder="Current passkey" value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="off" />}
      <input type="password" placeholder={changing ? "New passkey" : "Choose a passkey (6+ characters)"} value={p} onChange={(e) => setP(e.target.value)} autoComplete="new-password" />
      <button className="btn" onClick={async () => { const { ok, j } = await post({ action: "set", passkey: p, current: cur }); setMsg(ok ? "Passkey saved." : j.error); if (ok) { setP(""); setCur(""); setChanging(false); setState({ ...state, passkeySet: true }); } }}>{changing ? "Change passkey" : "Set passkey"}</button>
      {changing && <button className="btn alt" onClick={() => setChanging(false)}>Cancel</button>}
      <span className="mute"> {msg || "Full WhatsApp numbers are shown only after this passkey."}</span>
    </p>);
  return (
    <p className="row">
      {open ? <><span>Full numbers shown for {left} s.</span> <button className="btn alt" onClick={hide}>Hide now</button></>
        : <><input type="password" placeholder="Passkey" value={p} onChange={(e) => setP(e.target.value)} autoComplete="off" onKeyDown={(e) => { if (e.key === "Enter") (e.currentTarget.nextElementSibling as HTMLButtonElement)?.click(); }} />
          <button className="btn" disabled={!withPhone} onClick={async () => { const { ok, j } = await post({ action: "reveal", passkey: p }); setP(""); if (ok) { show(j.numbers, j.seconds); setMsg(""); } else setMsg(j.error); }}>Show numbers</button>
          <button className="btn alt" onClick={() => { setChanging(true); setMsg(""); }}>Change passkey</button></>}
      <span className="mute"> {msg || `${withPhone} buyer(s) with a WhatsApp number. Each reveal is written to the audit log.`}</span>
    </p>);
}

export function ContactToggle({ id, stopped }: { id: string; stopped: boolean }) {
  const r = useRouter(); const [busy, setBusy] = useState(false);
  return <button className="btn alt" disabled={busy} onClick={async () => { setBusy(true); await fetch(`/api/customers/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ doNotContact: !stopped }) }); setBusy(false); r.refresh(); }}>{stopped ? "Allow follow-ups again" : "Stop follow-ups"}</button>;
}

/** Pairing for the Leads bot (separate from the content bot). */
export function LeadsBotCard() {
  const [v, setV] = useState<{ tokenSet: boolean; paired: boolean; pairCode?: string } | null>(null);
  useEffect(() => { fetch("/api/leads/bot").then((r) => r.json()).then(setV).catch(() => undefined); }, []);
  const post = async (action: string) => { const r = await fetch("/api/leads/bot", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) }); setV(await r.json()); };
  if (!v) return null;
  return (
    <div className="card">
      <b>Leads bot (Telegram)</b>{" "}
      {!v.tokenSet ? <span className="mute">Not set up. Create a second bot with @BotFather, put <code>TELEGRAM_LEADS_BOT_TOKEN=...</code> in <code>webapp/.env</code> and restart. It is separate from the content bot.</span>
        : v.paired ? <span>Paired. Send buyer messages (/lead, /in) and what you sent (/sent) there. <button className="btn alt" onClick={() => post("unpair")}>Unpair</button></span>
        : <span>Token found. <button className="btn alt" onClick={() => post("pair")}>Make a pairing code</button>{v.pairCode && <> Send <code>/pair {v.pairCode}</code> to the Leads bot. The code works once.</>}</span>}
    </div>
  );
}

/** The conversation box on a buyer's page: log a message either way, or ask for a suggested reply. */
export function ConversationBox({ id }: { id: string }) {
  const r = useRouter(); const [t, setT] = useState(""); const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  const [sug, setSug] = useState<{ ok: boolean; english?: string; draft?: string; meaning?: string; decide?: string[]; note?: string; lang?: string; warnings?: string[]; read?: string[] } | null>(null);
  const post = async (action: string, text = t) => { setBusy(true); setMsg(""); const res = await fetch(`/api/customers/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, text }) }); const j = await res.json().catch(() => ({})); setBusy(false); return { ok: res.ok, j }; };
  return (
    <div className="card">
      <textarea rows={4} style={{ width: "100%" }} value={t} onChange={(e) => setT(e.target.value)} placeholder="Paste a message from the buyer, or what you sent them. For a suggested reply, leave it empty or write what you want to say in English or Indonesian." />
      <p className="row">
        <button className="btn" disabled={busy || t.trim().length < 2} onClick={async () => { const { ok, j } = await post("in"); setMsg(ok ? (j.kind === "duplicate" ? "Already logged." : `Logged from the buyer.${j.signals?.length ? ` Read: ${j.signals.join("; ")}` : ""}${j.inquiry ? ` New inquiry ${j.inquiry}.` : ""}`) : j.error); if (ok) { setT(""); r.refresh(); } }}>From the buyer</button>
        <button className="btn alt" disabled={busy || t.trim().length < 2} onClick={async () => { const { ok, j } = await post("sent"); setMsg(ok ? (j.feedback === "sent_diff" ? "Logged as sent by you. Your changes to the suggestion are noted for the Reply assistant." : "Logged as sent by you.") : j.error); if (ok) { setT(""); setSug(null); r.refresh(); } }}>I sent this</button>
        <button className="btn alt" disabled={busy} onClick={async () => { const { j } = await post("suggest"); setSug(j); }}>{t.trim() ? "Put it in the buyer's language" : "Suggest a reply"}</button>
        <span className="mute"> {busy ? "Working..." : msg}</span>
      </p>
      {sug && (sug.ok ? <div>
        {sug.english && <p><b>Buyer's last message in English:</b> {sug.english}</p>}
        <p><b>Suggested reply{sug.lang ? ` (${sug.lang})` : ""}:</b></p><pre dir="auto" style={{ whiteSpace: "pre-wrap" }}>{sug.draft}</pre>
        <p><b>Meaning:</b> {sug.meaning}</p>{!!sug.decide?.length && <p><b>You decide:</b> {sug.decide.join("; ")}</p>}
        {!!sug.warnings?.length && <p><b>Check before sending:</b> {sug.warnings.join("; ")}</p>}
        {!!sug.read?.length && <pre style={{ whiteSpace: "pre-wrap" }}>{sug.read.join("\n")}</pre>}
        <p>{/\[[A-Z][A-Z0-9 /_-]{2,}\]/.test(sug.draft ?? "") ? <span className="mute">Fill the [BLANKS] when you send it, then paste what you actually sent above and press &quot;I sent this&quot;.</span>
          : <button className="btn alt" onClick={async () => { const { ok, j } = await post("sent", sug.draft!); if (ok) { setSug(null); setMsg("Logged as sent by you."); r.refresh(); } else setMsg(j.error); }}>I sent this suggestion</button>}</p>
      </div> : <p className="mute">{sug.english ? `Buyer's last message in English: ${sug.english}. ` : ""}{sug.note}</p>)}
    </div>
  );
}
