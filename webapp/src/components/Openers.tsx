"use client";
import { useEffect, useState } from "react";
import { Table } from "./Table";

interface O { id: string; label: string; source: string; phrase: string; product?: string | null; bbq?: boolean; listsProducts?: boolean }
const PRODUCT = (o: O) => (o.listsProducts ? "ignored (form lists every product)" : o.bbq ? "BBQ, ask which" : o.product === "coconut" ? "coconut shisha" : o.product === "bbq-coconut" ? "coconut BBQ" : o.product ?? "unknown");

/** Pre-filled ad and form openers: what they imply, and adding the text of a new campaign. */
export function OpenersCard() {
  const [v, setV] = useState<{ own: O[]; defaults: O[] } | null>(null), [f, setF] = useState({ phrase: "", label: "", product: "coconut", source: "meta-ad" }), [err, setErr] = useState("");
  useEffect(() => { fetch("/api/leads/openers").then((r) => r.json()).then(setV).catch(() => undefined); }, []);
  const post = async (body: Record<string, unknown>) => { setErr(""); const r = await fetch("/api/leads/openers", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); const j = await r.json(); if (!r.ok) setErr(j.error); else { setV(j); setF({ ...f, phrase: "", label: "" }); } };
  if (!v) return null;
  return (
    <div className="card">
      <p className="mute">A buyer who taps an ad or the website form sends a pre-filled first message. The app recognises it, reads only what the buyer added, and takes the product from the ad. A website form that lists every product does not count as interest in all of them.</p>
      <Table sort={false}><table><thead><tr><th>Opener</th><th>Product it implies</th><th>Text</th><th></th></tr></thead><tbody>
        {[...v.own, ...v.defaults].map((o) => <tr key={o.id}><td>{o.label}{o.id.startsWith("own-") ? "" : <span className="mute"> (built in)</span>}</td><td>{PRODUCT(o)}</td><td className="mute" dir="auto">{o.phrase}</td><td>{o.id.startsWith("own-") && <button className="btn alt" onClick={() => post({ action: "remove", id: o.id })}>Remove</button>}</td></tr>)}
      </tbody></table></Table>
      <div className="row"><input placeholder="Paste the pre-filled text exactly" value={f.phrase} onChange={(e) => setF({ ...f, phrase: e.target.value })} style={{ flex: "1 1 260px" }} dir="auto" />{" "}
        <input placeholder="Name, e.g. Iraq hardwood ad" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} style={{ width: 180 }} />{" "}
        <select value={f.product} onChange={(e) => setF({ ...f, product: e.target.value })}><option value="coconut">Coconut shisha</option><option value="bbq-coconut">Coconut BBQ</option><option value="hardwood">Hardwood</option><option value="sawdust">Sawdust</option><option value="bbq">BBQ, product unknown</option><option value="">Product unknown</option></select>{" "}
        <select value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })}><option value="meta-ad">Meta ad</option><option value="web-form">Website form</option><option value="other">Other</option></select>{" "}
        <button className="btn" onClick={() => post(f)}>Add</button></div>
      {err && <p className="bad">{err}</p>}
    </div>
  );
}
