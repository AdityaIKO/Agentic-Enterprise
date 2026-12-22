"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { AutopilotSettings } from "@/lib/sales/types";

const post = async (url: string, body: unknown): Promise<string> => { const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), j = await r.json().catch(() => ({})); return r.ok ? "" : (j.error ?? "Failed"); };
const LABEL: Record<keyof AutopilotSettings, string> = { quotes: "quotes for complete inquiries", orders: "orders and purchase orders", reminders: "payment reminders", outreach: "second and third outreach messages" };
/** Which next steps KCMAS prepares by itself. Each one still waits for approval. */
export function AutopilotBar({ v }: { v: AutopilotSettings }) {
  const [err, setErr] = useState(""), r = useRouter();
  return <p className="mute">Prepared by itself, for your approval: {(Object.keys(LABEL) as (keyof AutopilotSettings)[]).map((k) => <label key={k} style={{ marginRight: 12 }}><input key={String(v[k])} type="checkbox" defaultChecked={v[k]} onChange={async (e) => { setErr(await post("/api/sales", { action: "autopilot", settings: { [k]: e.target.checked } })); r.refresh(); }} /> {LABEL[k]}</label>)}{err && <span className="bad">{err}</span>}</p>;
}

type Sh = { carrier: string; vessel: string; closing: string; etd: string; eta: string; status: string };
/** The vessel booking of an order, its documents and where the container is. */
export function BookingForm({ orderId, sh, docs }: { orderId: string; sh?: Sh; docs: { name: string; done: boolean }[] }) {
  const [f, setF] = useState<Sh>(sh ?? { carrier: "", vessel: "", closing: "", etd: "", eta: "", status: "booked" }), [err, setErr] = useState(""), r = useRouter(), url = `/api/orders/${orderId}/progress`;
  const send = async (b: unknown) => { const e = await post(url, b); setErr(e); if (!e) r.refresh(); }, set = (k: keyof Sh) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <div>
      <div className="row">
        <input placeholder="Carrier" aria-label="Carrier" value={f.carrier} onChange={set("carrier")} style={{ width: 130 }} /><input placeholder="Vessel" aria-label="Vessel" value={f.vessel} onChange={set("vessel")} style={{ width: 160 }} />
        {(["closing", "etd", "eta"] as const).map((k) => <label key={k}>{k === "closing" ? "Closing" : k === "etd" ? "Departure" : "Arrival"} <input type="date" value={f[k]} onChange={set(k)} style={{ width: 140 }} /></label>)}
        <button className="btn" onClick={() => send({ booking: { carrier: f.carrier, vessel: f.vessel, closing: f.closing, etd: f.etd, eta: f.eta } })}>{sh ? "Change the booking" : "Save the booking"}</button>
      </div>
      {sh && <div className="row"><label>Container is <select value={sh.status} onChange={(e) => send({ status: e.target.value })}>{["booked", "docs", "gated-in", "sailed", "arrived"].map((x) => <option key={x}>{x}</option>)}</select></label>
        {docs.map((d) => <label key={d.name}><input key={String(d.done)} type="checkbox" defaultChecked={d.done} onChange={(e) => send({ document: d.name, done: e.target.checked })} /> {d.name}</label>)}</div>}
      {err && <p className="bad">{err}</p>}
    </div>
  );
}
