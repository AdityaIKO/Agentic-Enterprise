"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { ProspectRun, ProspectSettings } from "@/lib/sales/types";

interface View { ready: boolean; running: boolean; settings: ProspectSettings; runs: ProspectRun[] }
/** The daily search for new buyers: switch, time, amount, "search now", and what each run found and refused. */
export function ProspectingPanel({ markets }: { markets: string[] }) {
  const [v, setV] = useState<View | null>(null), [market, setMarket] = useState(""), [err, setErr] = useState(""), was = useRef(false), r = useRouter();
  const get = () => fetch("/api/sales").then((x) => x.json()).then((x: View) => { setV(x); if (was.current && !x.running) r.refresh(); was.current = x.running; }).catch(() => undefined);
  useEffect(() => { void get(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!v?.running) return; const t = setInterval(get, 5000); return () => clearInterval(t); }, [v?.running]);   // eslint-disable-line react-hooks/exhaustive-deps
  const post = async (body: unknown) => { setErr(""); const x = await fetch("/api/sales", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), j = await x.json().catch(() => ({})); if (!x.ok) setErr(j.error ?? "Failed"); await get(); };
  if (!v) return null; const c = v.settings, set = (p: Partial<ProspectSettings>) => post({ action: "settings", settings: { ...c, ...p } });
  return (
    <div className="card">
      <b>Find new buyers</b> <span className="mute">{c.on ? `Runs every day at ${c.time}: ${c.searches} search(es), up to ${c.drafts} first message(s) prepared.` : "The daily search is off."}</span>
      {!v.ready && <p className="warn">Off until the model runs on your plan: put <code>AI_PROVIDER=plan</code> in <code>webapp/.env</code>, restart, and check with <code>npm run doctor</code>.</p>}
      <div className="row">
        <select value={market} onChange={(e) => setMarket(e.target.value)} aria-label="Market"><option value="">Best market now</option>{markets.map((m) => <option key={m}>{m}</option>)}</select>
        <button className="btn" disabled={!v.ready || v.running} onClick={() => post({ action: "run", market: market || undefined })}>{v.running ? "Searching, one to four minutes..." : "Search now"}</button>
        <label><input type="checkbox" checked={c.on} onChange={(e) => set({ on: e.target.checked })} /> every day</label>
        <label>at <input type="time" value={c.time} onChange={(e) => e.target.value && set({ time: e.target.value })} style={{ width: 110 }} /></label>
        <label>searches <input type="number" min={0} max={6} value={c.searches} onChange={(e) => set({ searches: Number(e.target.value) })} style={{ width: 60 }} /></label>
        <label>messages <input type="number" min={0} max={10} value={c.drafts} onChange={(e) => set({ drafts: Number(e.target.value) })} style={{ width: 60 }} /></label>
      </div>
      {err && <p className="bad">{err}</p>}
      {v.runs.length > 0 && <table><thead><tr><th>When</th><th>Where</th><th className="num">Found</th><th className="num">Kept</th><th className="num">Messages</th><th>Refused, and why</th></tr></thead><tbody>
        {v.runs.map((x) => <tr key={x.id}><td>{new Date(x.t).toLocaleString()}</td><td>{x.arm.market}<div className="mute">{x.arm.angle}</div></td><td className="num">{x.found}</td><td className="num">{x.kept.length}</td><td className="num">{x.drafts}</td>
          <td className="mute">{x.note ? `${x.note}. ` : ""}{x.rejected.slice(0, 4).map((q) => `${q.name}: ${q.why}`).join("; ")}{x.rejected.length > 4 ? `; and ${x.rejected.length - 4} more` : ""}</td></tr>)}
      </tbody></table>}
    </div>
  );
}
/** One approved message: open it in Gmail filled in, or copy the text for a contact form or LinkedIn. */
export function SendHelp({ text, gmail }: { text: string; gmail?: string | null }) {
  const [done, setDone] = useState(false);
  return <span className="row">{gmail && <a className="btn" href={gmail} target="_blank" rel="noreferrer">Open in Gmail</a>}<button className="btn alt" onClick={async () => { await navigator.clipboard.writeText(text.replace(/^Subject:.*\n+/, "")); setDone(true); }}>{done ? "Copied" : "Copy the text"}</button></span>;
}
