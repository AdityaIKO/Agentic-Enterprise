"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

async function post(url: string, body: unknown) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { ok: res.ok, j: await res.json().catch(() => ({})) };
}

/** Link the order's shipment to its vessel once the B/L is out: vessel name, MMSI or IMO, B/L number. */
export function TrackForm({ orderId, current }: { orderId: string; current?: string }) {
  const [v, setV] = useState(current ?? ""), [msg, setMsg] = useState(""), r = useRouter();
  return (
    <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      <input value={v} onChange={(e) => setV(e.target.value)} placeholder="MV Baltic Star 563012345 BL-123" aria-label="Vessel, MMSI or IMO, B/L number" style={{ flex: "1 1 260px" }} />
      <button className="btn" onClick={async () => { const { ok, j } = await post("/api/vessels", { line: `${orderId} ${v}` }); setMsg(ok ? (j.feed === "on" ? "Tracking. Positions come in as the ship reports them." : "Saved. The AIS feed is off until AISSTREAM_API_KEY is set in .env.") : j.error); if (ok) r.refresh(); }}>Track vessel</button>
      {msg && <span className="mute">{msg}</span>}
    </div>
  );
}

/** Paste the forwarder's B/L draft; the Documents agent checks it and files one proposal. */
export function BlForm({ orderId }: { orderId: string }) {
  const [t, setT] = useState(""), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false), r = useRouter();
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <textarea value={t} onChange={(e) => setT(e.target.value)} rows={6} placeholder="Paste the B/L draft text here (shipper, consignee, notify, vessel, ports, containers, weights, description...)" aria-label="B/L draft text" />
      <div className="row" style={{ gap: 8, alignItems: "center" }}>
        <button className="btn" disabled={busy || t.trim().length < 40} onClick={async () => { setBusy(true); const { ok, j } = await post(`/api/orders/${orderId}/bl`, { text: t }); setBusy(false); setMsg(ok ? (j.accept ? "Matches the order. The proposal to accept it is on Today." : "Corrections needed. The request to the forwarder is on Today to edit and approve.") : j.error); if (ok) { setT(""); r.refresh(); } }}>{busy ? "Checking..." : "Check B/L draft"}</button>
        {msg && <span className="mute">{msg}</span>}
      </div>
    </div>
  );
}

/** Watch any ship with no order: its name, MMSI or IMO ("MSC AMEERA III to Jeddah"), or a pasted B/L, even an expired one. */
export function WatchForm() {
  const [v, setV] = useState(""), [bl, setBl] = useState(""), [showBl, setShowBl] = useState(false), [msg, setMsg] = useState(""), r = useRouter();
  const done = (ok: boolean, j: any) => {
    if (!ok) return setMsg(j.error);
    const read = j.read ? `Read from the B/L: ${j.read.vessel ?? "?"}${j.read.imo ? `, IMO ${j.read.imo}` : ""}${j.read.dest ? `, to ${j.read.dest}` : ""}. ` : "";
    setMsg(read + (j.feed !== "on" ? "Saved. The AIS feed is off until AISSTREAM_API_KEY is set in .env." : j.seeking ? "Looking for its MMSI in the ships' own broadcasts (up to 30 minutes). Refresh to see it." : "Watching. Positions come in as the ship reports them."));
    setV(""); setBl(""); r.refresh();
  };
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <input value={v} onChange={(e) => setV(e.target.value)} placeholder="MSC AMEERA III, or 636022078, or IMO 9346017 (add: to Jeddah)" aria-label="Vessel name, MMSI or IMO, destination" style={{ flex: "1 1 260px" }} />
        <button className="btn" disabled={!v.trim()} onClick={async () => { const { ok, j } = await post("/api/vessels", { line: v }); done(ok, j); }}>Watch vessel</button>
        <button className="btn alt" onClick={() => setShowBl(!showBl)}>{showBl ? "Hide B/L" : "Paste a B/L instead"}</button>
      </div>
      {showBl && <>
        <textarea value={bl} onChange={(e) => setBl(e.target.value)} rows={6} placeholder="Paste the B/L text. The vessel, IMO (if printed) and port of discharge are read from it. An expired B/L is fine." aria-label="B/L text" />
        <div><button className="btn" disabled={bl.trim().length < 20} onClick={async () => { const { ok, j } = await post("/api/vessels", { bl }); done(ok, j); }}>Read B/L and watch the vessel</button></div>
      </>}
      {msg && <span className="mute">{msg}</span>}
    </div>
  );
}
export function UntrackButton({ id }: { id: string }) {
  const r = useRouter();
  return <button className="btn alt" onClick={async () => { await post("/api/vessels", { untrack: id }); r.refresh(); }}>Stop watching</button>;
}
