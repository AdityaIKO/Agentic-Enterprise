"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Proposal } from "@/lib/types";
import { REJECT_CODES, editableText, type RejectCode } from "@/lib/feedback-shared";

export function ActionButton({ url, body, label, alt, onDone }: { url: string; body?: unknown; label: string; alt?: boolean; onDone?: (j: any) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const r = useRouter();
  return (
    <span>
      <button className={"btn" + (alt ? " alt" : "")} disabled={busy} onClick={async () => {
        setBusy(true); setErr("");
        const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });
        const j = await res.json().catch(() => ({}));
        setBusy(false);
        if (!res.ok) setErr(j.error || "Failed"); else { onDone?.(j); r.refresh(); }
      }}>{busy ? "Working..." : label}</button>
      {err && <span className="bad"> {err}</span>}
    </span>
  );
}

type CardP = { id: string; agent: string; title: string; summary: string; detail?: string; level: number; large?: boolean; action: { type: string; data: unknown }; redraftOf?: string };
/** Approve, edit and approve, or reject with a reason. A rejection with a reason goes back to the agent for one redraft where that makes sense. */
export function ProposalCard({ p }: { p: CardP }) {
  const [ok, setOk] = useState(false);
  const [mode, setMode] = useState<"" | "edit" | "reject">("");
  const editable = editableText(p as Proposal);
  const [text, setText] = useState(editable ?? "");
  const [code, setCode] = useState<RejectCode | "">("");
  const [why, setWhy] = useState("");
  const [note, setNote] = useState("");
  const approveBlocked = p.large && !ok;
  return (
    <div className="card pending">
      <div><span className="tag">{p.agent}</span><span className="tag">needs your approval (level {p.level})</span>{p.large && <span className="tag high">large order</span>}{p.redraftOf && <span className="tag">redraft of {p.redraftOf}</span>}</div>
      <p style={{ margin: "6px 0 2px" }}><b>{p.title}</b></p>
      <p className="mute" style={{ margin: "0 0 6px" }}>{p.summary}</p>
      {mode === "edit" ? <textarea value={text} onChange={(e) => setText(e.target.value)} style={{ minHeight: 160 }} aria-label="Edit the draft" /> : p.detail && <pre>{p.detail}</pre>}
      {p.large && <label style={{ display: "block", margin: "6px 0" }}><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /> Second confirmation: I checked buyer credit, supplier capacity and the down payment.</label>}
      {mode === "reject" && (
        <div style={{ margin: "8px 0" }}>
          <p style={{ margin: "0 0 4px" }}>Why not? The agent learns from it{editable ? " and tries once more" : ""}.</p>
          <div className="row" role="radiogroup" aria-label="Reason">
            {REJECT_CODES.map((c) => <label key={c.id} title={c.hint} style={{ marginRight: 10 }}><input type="radio" name={`why-${p.id}`} checked={code === c.id} onChange={() => setCode(c.id)} /> {c.label}</label>)}
          </div>
          <input value={why} onChange={(e) => setWhy(e.target.value)} placeholder="In a few words (optional, helps the redraft)" style={{ width: "100%", marginTop: 6 }} aria-label="Reason in your words" />
        </div>
      )}
      <p className="mute" style={{ margin: "0 0 6px" }}>Nothing happens until you decide. Agents cannot approve for you.</p>
      <div className="row">
        {mode === "" && <>
          {approveBlocked ? <button className="btn" disabled>Approve</button> : <ActionButton url={`/api/proposals/${p.id}`} body={{ decision: "approved", confirmLarge: ok }} label="Approve" />}
          {editable !== undefined && <button className="btn alt" onClick={() => setMode("edit")}>Edit and approve</button>}
          <button className="btn alt" onClick={() => setMode("reject")}>Reject</button>
        </>}
        {mode === "edit" && <>
          <ActionButton url={`/api/proposals/${p.id}`} body={{ decision: "approved", confirmLarge: ok, editedText: text }} label="Approve my version" />
          <button className="btn alt" onClick={() => { setMode(""); setText(editable ?? ""); }}>Cancel</button>
        </>}
        {mode === "reject" && <>
          {code ? <ActionButton url={`/api/proposals/${p.id}`} body={{ decision: "rejected", reason: { code, text: why } }} label="Reject" alt onDone={(j) => setNote(j.redraft?.note ?? "")} /> : <button className="btn alt" disabled>Pick a reason</button>}
          <button className="btn alt" onClick={() => setMode("")}>Cancel</button>
        </>}
      </div>
      {note && <p className="mute">{note}</p>}
    </div>
  );
}

export function RfqForm() {
  const [text, setText] = useState(""); const [phone, setPhone] = useState(""); const [note, setNote] = useState("");
  const r = useRouter();
  return (
    <div>
      <p><label>Buyer's WhatsApp number (optional, with country code) <input value={phone} onChange={(e) => { setPhone(e.target.value); setNote(""); }} placeholder="+49 151 2345 6789" style={{ width: 220 }} autoComplete="off" /></label>
        <span className="mute"> The same number is always the same buyer. It is stored encrypted and shown masked.</span></p>
      <textarea value={text} onChange={(e) => { setText(e.target.value); setNote(""); }} placeholder="Paste the buyer's email or WhatsApp message here..." />
      <div className="row">
        <ActionButton url="/api/agents/rfq" body={{ text, phone }} label="Run RFQ agent" onDone={(j) => {
          if (j.id) return r.push(`/inquiries/${j.id}`);
          if (j.kind === "reply") { setText(""); setNote(`Logged as a reply from ${j.buyer} (${j.masked}). Follow-ups for this buyer now count from today.`); return; }
          setNote(`Already logged: this message from ${j.buyer ?? "this buyer"} (${j.masked}) is on file.`);
        }} />
        <button className="btn alt" onClick={() => setText(SAMPLE)}>Use sample message</button>
      </div>
      {note && <p className="mute">{note}</p>}
    </div>
  );
}
const SAMPLE = `Dear Sir,

We are a hookah charcoal distributor in Hamburg. Please quote 1 x 20ft container of coconut shisha charcoal, Premium grade, 10 kg master boxes. Terms CIF Hamburg. Our target price is $994/MT. We need shipment before end of next month.

Best regards,
Hookah Supply GmbH`;

export function SupplierEditor({ p }: { p: { id: string; capacityTPerMonth: number; leadDays20ft: number; leadDays40ft: number; packingDays: number; reliability: number; paymentTerms: string; active: boolean } }) {
  const [v, setV] = useState(p);
  const [saved, setSaved] = useState(false);
  const r = useRouter();
  const set = (k: string, val: number | boolean | string) => { setV({ ...v, [k]: val } as any); setSaved(false); };
  return (
    <>
      <td><input className="n" type="number" value={v.capacityTPerMonth} onChange={(e) => set("capacityTPerMonth", +e.target.value)} /></td>
      <td><input className="n" type="number" value={v.leadDays20ft} onChange={(e) => set("leadDays20ft", +e.target.value)} /></td>
      <td><input className="n" type="number" value={v.leadDays40ft} onChange={(e) => set("leadDays40ft", +e.target.value)} /></td>
      <td><input className="n" type="number" value={v.packingDays} onChange={(e) => set("packingDays", +e.target.value)} /></td>
      <td><input className="n" type="number" step="0.05" min="0" max="1" value={v.reliability} onChange={(e) => set("reliability", +e.target.value)} /></td>
      <td><input style={{ width: 130 }} value={v.paymentTerms} onChange={(e) => set("paymentTerms", e.target.value)} /></td>
      <td><input type="checkbox" checked={v.active} onChange={(e) => set("active", e.target.checked)} /></td>
      <td><button className="btn alt" onClick={async () => { await fetch(`/api/suppliers/${p.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(v) }); setSaved(true); r.refresh(); }}>{saved ? "Saved" : "Save"}</button></td>
    </>
  );
}

export function ProductEditor({ p }: { p: { id: string; listPriceUsdT: number; listPriceAltUsdT?: number; supplierPriceUsdT: number; supplierPriceAltUsdT?: number } }) {
  const [v, setV] = useState(p);
  const [saved, setSaved] = useState(false);
  const r = useRouter();
  const set = (k: string, val: number) => { setV({ ...v, [k]: val } as any); setSaved(false); };
  return (
    <>
      <td><input className="n" type="number" value={v.supplierPriceUsdT} onChange={(e) => set("supplierPriceUsdT", +e.target.value)} /></td>
      <td>{v.supplierPriceAltUsdT !== undefined ? <input className="n" type="number" value={v.supplierPriceAltUsdT} onChange={(e) => set("supplierPriceAltUsdT", +e.target.value)} /> : <span className="mute">-</span>}</td>
      <td><input className="n" type="number" value={v.listPriceUsdT} onChange={(e) => set("listPriceUsdT", +e.target.value)} /></td>
      <td>{v.listPriceAltUsdT !== undefined ? <input className="n" type="number" value={v.listPriceAltUsdT} onChange={(e) => set("listPriceAltUsdT", +e.target.value)} /> : <span className="mute">-</span>}</td>
      <td><button className="btn alt" onClick={async () => { await fetch(`/api/products/${p.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(v) }); setSaved(true); r.refresh(); }}>{saved ? "Saved" : "Save"}</button></td>
    </>
  );
}

export function NegotiationBox({ productId, listFob, floor, withInner }: { productId: string; listFob: number; floor: number; withInner?: boolean }) {
  const [counter, setCounter] = useState<number>(Math.round(listFob * 0.95));
  const [round, setRound] = useState(1);
  const [res, setRes] = useState<any>(null);
  return (
    <div className="card">
      <div className="row">
        <span>Buyer counter (USD/t FOB):</span>
        <input className="n" type="number" value={counter} onChange={(e) => setCounter(+e.target.value)} />
        <span>Round:</span>
        <select value={round} onChange={(e) => setRound(+e.target.value)}>{[1, 2, 3, 4].map((x) => <option key={x} value={x}>{x}</option>)}</select>
        <button className="btn" onClick={async () => { const r = await fetch("/api/agents/negotiate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ productId, counterFob: counter, round, withInner }) }); setRes(await r.json()); }}>Ask negotiation agent</button>
      </div>
      <p className="mute" style={{ margin: 0 }}>Your list: USD {listFob} FOB. Floor: USD {floor} FOB.</p>
      {res && <p><span className={"tag " + (res.decision === "accept" ? "ok" : res.decision === "decline" ? "high" : "medium")}>{res.decision}</span> <b>USD {res.offerFobUsdT}</b>. {res.message}</p>}
    </div>
  );
}

export function ContentForm() {
  const [kind, setKind] = useState("linkedin");
  const [product, setProduct] = useState("coconut");
  return (
    <div className="row">
      <select value={kind} onChange={(e) => setKind(e.target.value)}><option value="linkedin">LinkedIn post</option><option value="email">Outreach e-mail</option><option value="google-ads">Google Ads text</option></select>
      <select value={product} onChange={(e) => setProduct(e.target.value)}><option value="coconut">Coconut shisha charcoal</option><option value="sawdust">Sawdust charcoal</option><option value="hardwood">Hardwood charcoal</option></select>
      <ActionButton url="/api/marketing/draft" body={{ kind, product }} label="Draft content" />
    </div>
  );
}

export function SettingsForm({ s }: { s: Record<string, number> }) {
  const [v, setV] = useState(s);
  const [msg, setMsg] = useState("");
  const r = useRouter();
  const labels: Record<string, string> = { maxDiscountPct: "Max discount off list price in negotiation (%)", minMarkupPct: "Never sell below supplier price plus this markup (%)", idrPerUsd: "IDR per USD (for supplier quotes in IDR)", bagKg: "Box/bag size on packing list (kg)", largeOrderContainers40ft: "A LARGE order = at least this many 40ft containers (N x 25 t); approving it needs a second confirmation" };
  return (
    <div>
      <table><tbody>{Object.keys(labels).map((k) => (
        <tr key={k}><td>{labels[k]}</td><td><input className="n" type="number" step="any" value={v[k]} onChange={(e) => setV({ ...v, [k]: +e.target.value })} /></td></tr>
      ))}</tbody></table>
      <button className="btn" onClick={async () => { await fetch("/api/settings", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(v) }); setMsg("Saved"); r.refresh(); }}>Save settings</button> <span className="ok">{msg}</span>
    </div>
  );
}

const SAMPLE_LEADS = `Company,Country,Website,Contact,Title,Email,Notes
Example Shisha Wholesale Ltd,United Arab Emirates,example-shisha.test,Sam Buyer,Purchasing Manager,sam@example-shisha.test,Importer of hookah charcoal by the container
Example Grill Import BV,Netherlands,,,Owner,info@example-grill.test,BBQ charcoal importer and distributor`;

export function LeadTools({ discoverReady }: { discoverReady: boolean }) {
  const [text, setText] = useState("");
  const [msg, setMsg] = useState("");
  const r = useRouter();
  return (
    <div>
      <h3>1. Import leads</h3>
      <p className="mute">Paste rows exported from LinkedIn Sales Navigator, a trade-data service (importer lists), a B2B marketplace, or your own sheet. Columns are detected by header (Company, Country, Website, Contact, Title, Email, LinkedIn, Notes). Duplicates are skipped by website or name.</p>
      <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Company,Country,Website,Contact,Title,Email,Notes" style={{ minHeight: 90 }} />
      <div className="row">
        <ActionButton url="/api/leads/import" body={{ text }} label="Import and score" onDone={(j) => setMsg(`${j.added} added, ${j.duplicates} duplicates skipped`)} />
        <button className="btn alt" onClick={() => setText(SAMPLE_LEADS)}>Use sample rows</button>
        <span className="ok">{msg}</span>
      </div>
      <h3>2. Discover new importers on the web</h3>
      {discoverReady ? (
        <div className="row"><ActionButton url="/api/leads/discover" body={{}} label="Search priority markets" onDone={(j) => setMsg(`${j.added} new leads from ${j.queries} searches${j.errors?.length ? " (errors: " + j.errors.join("; ") + ")" : ""}`)} /></div>
      ) : (
        <p className="warn">Web discovery is off: set <code>BRAVE_SEARCH_API_KEY</code> on the server. It runs searches such as "charcoal importer Turkey" and "site:linkedin.com/company hookah distributor Germany" through a search API, turns the results into leads, and scores them. It never scrapes LinkedIn pages.</p>
      )}
      <div className="row"><ActionButton url="/api/leads/rescore" label="Re-score all leads" alt /></div>
    </div>
  );
}

export function LeadStatusForm({ id, status, notes }: { id: string; status: string; notes: string }) {
  const [st, setSt] = useState(status);
  const [nt, setNt] = useState(notes);
  const [saved, setSaved] = useState(false);
  const r = useRouter();
  return (
    <div>
      <div className="row">
        <select value={st} onChange={(e) => { setSt(e.target.value); setSaved(false); }}>{["new", "verified", "contacted", "replied", "rfq", "won", "lost", "skip"].map((x) => <option key={x}>{x}</option>)}</select>
        <button className="btn alt" onClick={async () => { await fetch(`/api/leads/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: st, notes: nt }) }); setSaved(true); r.refresh(); }}>{saved ? "Saved" : "Save status and notes"}</button>
      </div>
      <textarea value={nt} onChange={(e) => { setNt(e.target.value); setSaved(false); }} style={{ minHeight: 70 }} />
    </div>
  );
}

export function AddSupplier() {
  const blank = { name: "", region: "", categories: [] as string[], role: "primary", capacityTPerMonth: 50, leadDays20ft: 10, leadDays40ft: 14, packingDays: 4, reliability: 0.8, paymentTerms: "" };
  const [v, setV] = useState(blank); const [msg, setMsg] = useState(""); const r = useRouter();
  const set = (k: string, val: unknown) => { setV({ ...v, [k]: val } as typeof blank); setMsg(""); };
  const lines: [string, string][] = [["coconut", "Coconut shisha"], ["sawdust", "Sawdust"], ["hardwood", "Hardwood (Halaban, Tamarind, Mixed)"]];
  return (
    <div className="card">
      <h3>Add a supplier</h3>
      <p className="row"><input placeholder="Supplier name" value={v.name} onChange={(e) => set("name", e.target.value)} /> <input placeholder="Region, for example Central Java" value={v.region} onChange={(e) => set("region", e.target.value)} />
        <select value={v.role} onChange={(e) => set("role", e.target.value)}><option value="primary">primary</option><option value="backup">backup</option></select></p>
      <p className="row">Supplies: {lines.map(([id, name]) => <label key={id} style={{ marginRight: 12 }}><input type="checkbox" checked={v.categories.includes(id)} onChange={(e) => set("categories", e.target.checked ? [...v.categories, id] : v.categories.filter((x) => x !== id))} /> {name}</label>)}</p>
      <p className="row">
        <label>Capacity t/month <input className="n" type="number" value={v.capacityTPerMonth} onChange={(e) => set("capacityTPerMonth", +e.target.value)} /></label>
        <label> Lead 20ft <input className="n" type="number" value={v.leadDays20ft} onChange={(e) => set("leadDays20ft", +e.target.value)} /></label>
        <label> Lead 40ft <input className="n" type="number" value={v.leadDays40ft} onChange={(e) => set("leadDays40ft", +e.target.value)} /></label>
        <label> Packing <input className="n" type="number" value={v.packingDays} onChange={(e) => set("packingDays", +e.target.value)} /></label>
        <label> Reliability <input className="n" type="number" step="0.05" min="0" max="1" value={v.reliability} onChange={(e) => set("reliability", +e.target.value)} /></label>
        <label> Payment terms <input style={{ width: 280 }} placeholder="for example 30% DP, 70% before loading" value={v.paymentTerms} onChange={(e) => set("paymentTerms", e.target.value)} /></label></p>
      <p><button className="btn" onClick={async () => { const res = await fetch("/api/suppliers", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(v) }); const j = await res.json().catch(() => ({})); if (res.ok) { setV(blank); setMsg(`Added ${j.id}.`); r.refresh(); } else setMsg(j.error ?? "Failed"); }}>Add supplier</button> <span className="mute">{msg}</span></p>
    </div>
  );
}

