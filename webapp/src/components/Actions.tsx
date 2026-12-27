"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Proposal } from "@/lib/types";
import { toast } from "./Shell";
import { Icon } from "./Icon";
import { REJECT_CODES, editableText, type RejectCode } from "@/lib/feedback-shared";

/** Sends a change to the server. Returns the answer, or null after showing what went wrong. Nothing says "saved" unless the server said so. */
export async function send(url: string, body: unknown = {}, method = "POST"): Promise<any | null> {
  try {
    const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), j = await res.json().catch(() => ({}));
    if (res.ok) return j; toast(j.error || "That did not work. Try again.", "bad"); return null;
  } catch { toast("No connection to KCMAS. Check that the app is running, then try again.", "bad"); return null; }
}
/** One button, one action. ask: a second click is needed, for steps that are hard to undo. done: what to say when it worked; {name} is filled from the answer. */
export function ActionButton({ url, body, label, alt, kind = "", ask, done, onDone }: { url: string; body?: unknown; label: string; alt?: boolean; kind?: "" | "go" | "no" | "sm"; ask?: string; done?: string | ((j: any) => string); onDone?: (j: any) => void }) {
  const [busy, setBusy] = useState(false), [sure, setSure] = useState(false), r = useRouter();
  useEffect(() => { if (!sure) return; const t = setTimeout(() => setSure(false), 6000); return () => clearTimeout(t); }, [sure]);
  return <button className={`btn ${alt ? "alt" : ""} ${sure ? "go" : kind}`} disabled={busy} aria-busy={busy} onClick={async () => {
    if (ask && !sure) return setSure(true);
    setSure(false); setBusy(true); const j = await send(url, body); setBusy(false);
    if (j) { const t = typeof done === "function" ? done(j) : done?.replace(/\{(\w+)\}/g, (_, k) => String(j[k] ?? "")); if (t) toast(t); onDone?.(j); r.refresh(); }
  }}>{busy ? "Working…" : sure ? ask : label}</button>;
}

type CardP = { id: string; agent: string; title: string; summary: string; detail?: string; level: number; large?: boolean; action: { type: string; data: unknown }; redraftOf?: string; pictures?: { src: string; name: string }[] };
/** Approve, edit and approve, or reject with a reason. A rejection with a reason goes back to the agent for one redraft where that makes sense. */
export function ProposalCard({ p }: { p: CardP }) {
  const [ok, setOk] = useState(false);
  const [mode, setMode] = useState<"" | "edit" | "reject">("");
  const editable = editableText(p as Proposal);
  const [text, setText] = useState(editable ?? "");
  const [code, setCode] = useState<RejectCode | "">("");
  const [why, setWhy] = useState("");
  const approveBlocked = p.large && !ok;
  return (
    <article className="card pending decide" id={p.id}>
      <div className="meta"><span>{p.agent}</span>{p.large && <span className="tag high">Large order</span>}{p.redraftOf && <span className="tag">Second try of {p.redraftOf}</span>}<span style={{ marginInlineStart: "auto" }}>{p.id}</span></div>
      <h4>{p.title}</h4>
      <p className="mute" style={{ whiteSpace: "pre-line" }}>{p.summary}</p>
      {!!p.pictures?.length && <a href="/content" className="thumbs" aria-label="Look at the posts">{p.pictures.map((x) => <span key={x.src} className="thumb" style={{ width: 104, height: 142 }}><img src={x.src} alt={x.name} /></span>)}</a>}
      {mode === "edit" ? <textarea value={text} onChange={(e) => setText(e.target.value)} style={{ minHeight: 200 }} aria-label="Edit the draft" /> : p.detail && <pre dir="auto">{p.detail}</pre>}
      {p.large && <label className="confirm"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /> <span>I checked the buyer&apos;s credit, the supplier&apos;s capacity and the down payment.</span></label>}
      {mode === "reject" && (
        <div style={{ margin: "8px 0" }}>
          <p style={{ marginBottom: 8 }}>Why not? The agent learns from it{editable ? " and tries once more" : ""}.</p>
          <div className="chips" role="group" aria-label="Reason">{REJECT_CODES.map((c) => <button type="button" key={c.id} className="chip" title={c.hint} aria-pressed={code === c.id} onClick={() => setCode(c.id)}>{c.label}</button>)}</div>
          <input value={why} onChange={(e) => setWhy(e.target.value)} placeholder="In a few words (optional, helps the second try)" style={{ width: "100%", marginTop: 10 }} aria-label="Reason in your words" />
        </div>
      )}
      <div className="row">
        {mode === "" && <>
          {approveBlocked ? <button className="btn go" disabled title="Tick the check above first">Approve</button> : <ActionButton url={`/api/proposals/${p.id}`} body={{ decision: "approved", confirmLarge: ok }} label={p.pictures?.length ? "OK to post" : "Approve"} kind="go" done={`Approved: ${p.title}`} />}{!!p.pictures?.length && <a className="btn alt" href="/content">Look or change</a>}
          {editable !== undefined && <button className="btn alt" onClick={() => setMode("edit")}>Edit first</button>}
          <button className="btn no" onClick={() => setMode("reject")}>Reject</button>
        </>}
        {mode === "edit" && <>
          <ActionButton url={`/api/proposals/${p.id}`} body={{ decision: "approved", confirmLarge: ok, editedText: text }} label="Approve my version" kind="go" done="Approved with your changes" />
          <button className="btn alt" onClick={() => { setMode(""); setText(editable ?? ""); }}>Cancel</button>
        </>}
        {mode === "reject" && <>
          {code ? <ActionButton url={`/api/proposals/${p.id}`} body={{ decision: "rejected", reason: { code, text: why } }} label="Reject" kind="no" done={(j) => j.redraft?.note || "Rejected. The agent remembers why."} /> : <button className="btn no" disabled>Pick a reason</button>}
          <button className="btn alt" onClick={() => setMode("")}>Cancel</button>
        </>}
      </div>
    </article>
  );
}

/** The decisions one at a time, the one that earns the most first, or all of them in a list. */
export function Decisions({ list }: { list: CardP[] }) {
  const [i, setI] = useState(0), [all, setAll] = useState(false), n = list.length, at = Math.min(i, Math.max(0, n - 1));
  useEffect(() => { const jump = () => { const k = list.findIndex((p) => `#${p.id}` === location.hash); if (k >= 0) setI(k); }; jump(); addEventListener("hashchange", jump); return () => removeEventListener("hashchange", jump); }, [list]);
  if (!n) return <div className="empty"><b>Nothing waits for your decision</b>The agents bring quotes, orders, reminders and posts here when they are ready.</div>;
  return (
    <section aria-label="Decisions">
      <div className="sec" style={{ marginTop: 0 }}><h3>Decide {n > 1 ? `(${n})` : ""}</h3>{n > 1 && <div className="deck-nav">{!all && <><button className="icon-btn" aria-label="Previous" disabled={!at} onClick={() => setI(at - 1)}><Icon name="back" size={18} /></button><span>{at + 1} of {n}</span><button className="icon-btn" aria-label="Next" disabled={at >= n - 1} onClick={() => setI(at + 1)}><Icon name="arrow" size={18} /></button></>}<button className="btn sm alt" onClick={() => setAll(!all)}>{all ? "One at a time" : "Show all"}</button></div>}</div>
      {all ? list.map((p) => <ProposalCard key={p.id} p={p} />) : <ProposalCard key={list[at].id} p={list[at]} />}
      <p className="mute small">Nothing happens until you decide. No agent can approve for you.</p>
    </section>
  );
}

export function RfqForm() {
  const [text, setText] = useState(""), [phone, setPhone] = useState(""), [note, setNote] = useState(""), r = useRouter();
  return (
    <div className="card" id="new" style={{ scrollMarginTop: 80 }}>
      <label className="field"><span>What the buyer wrote</span><textarea value={text} onChange={(e) => { setText(e.target.value); setNote(""); }} placeholder="Paste the e-mail or WhatsApp message, in any language" dir="auto" /></label>
      <div className="row" style={{ alignItems: "flex-end" }}>
        <label className="field"><span>WhatsApp number <small className="mute">(optional)</small></span><input value={phone} onChange={(e) => { setPhone(e.target.value); setNote(""); }} placeholder="+49 151 2345 6789" autoComplete="off" inputMode="tel" title="Stored encrypted and shown masked. The same number is always the same buyer." /></label>
        <ActionButton url="/api/agents/rfq" body={{ text, phone }} label="Read it and price it" kind="go" onDone={(j) => {
          if (j.id) return r.push(`/inquiries/${j.id}`);
          if (j.kind === "reply") { setText(""); setNote(`Kept as a reply from ${j.buyer} (${j.masked}). Follow-ups for this buyer now count from today.`); return; }
          setNote(`Already here: this message from ${j.buyer ?? "this buyer"} (${j.masked}) is on file.`);
        }} />
        {!text && <button className="btn alt" onClick={() => setText(SAMPLE)}>Try an example</button>}
      </div>
      {note && <p role="status">{note}</p>}
    </div>
  );
}
const SAMPLE = `Dear Sir,

We are a hookah charcoal distributor in Hamburg. Please quote 1 x 20ft container of coconut shisha charcoal, Premium grade, 10 kg master boxes. Terms CIF Hamburg. Our target price is $994/MT. We need shipment before end of next month.

Best regards,
Hookah Supply GmbH`;

const Save = ({ dirty, save }: { dirty: boolean; save: () => Promise<boolean> }) => { const [busy, setBusy] = useState(false); return !dirty && !busy ? null : <button className="btn sm" disabled={busy} onClick={async () => { setBusy(true); await save(); setBusy(false); }}>{busy ? "Saving…" : "Save"}</button>; };
type Sup = { id: string; name?: string; capacityTPerMonth: number; leadDays20ft: number; leadDays40ft: number; packingDays: number; reliability: number; paymentTerms: string; active: boolean; rest?: string };
/** One supplier as a card with its numbers. */
export function SupplierEditor({ p, usedT }: { p: Sup; usedT?: number }) {
  const [v, setV] = useState(p), [dirty, setDirty] = useState(false), r = useRouter();
  const set = (k: keyof Sup, val: number | boolean | string) => { setV({ ...v, [k]: val }); setDirty(true); };
  const N = (k: keyof Sup, label: string, more: Record<string, unknown> = {}) => <label className="field"><span>{label}</span><input className="n" type="number" min={0} value={v[k] as number} onChange={(e) => set(k, +e.target.value)} {...more} /></label>;
  return (
    <div>
      <div className="row" style={{ gap: 18, alignItems: "flex-end" }}>
        {N("capacityTPerMonth", "Tons a month")}{N("leadDays20ft", "Days, 20 ft")}{N("leadDays40ft", "Days, 40 ft")}{N("packingDays", "Packing days")}{N("reliability", "On time (0 to 1)", { step: 0.05, max: 1 })}
        <label className="field"><span>Payment terms</span><input value={v.paymentTerms} onChange={(e) => set("paymentTerms", e.target.value)} placeholder="30% first, 70% before loading" style={{ width: 230 }} /></label>
        <label className="field"><span>14 days&apos; rest before packing</span><select value={v.rest ?? ""} onChange={(e) => set("rest", e.target.value)}><option value="">Not asked yet</option><option value="in">In the days on the left</option><option value="add">Not in them: add 14 days</option></select></label>
        <label style={{ paddingBottom: 9 }}><input type="checkbox" checked={v.active} onChange={(e) => set("active", e.target.checked)} /> In use</label>
        <Save dirty={dirty} save={async () => { const j = await send(`/api/suppliers/${p.id}`, v, "PATCH"); if (j) { setDirty(false); toast("Supplier saved"); r.refresh(); } return !!j; }} />
      </div>
      {usedT !== undefined && usedT > 0 && <p className="mute small" style={{ margin: 0 }}>{usedT} t of open orders are with this supplier.</p>}
    </div>
  );
}

type Pr = { id: string; listPriceUsdT: number; listPriceAltUsdT?: number; supplierPriceUsdT: number; supplierPriceAltUsdT?: number };
/** Prices of one product, with the margin moving while you type. */
export function ProductEditor({ p }: { p: Pr }) {
  const [v, setV] = useState(p), [dirty, setDirty] = useState(false), r = useRouter(), set = (k: keyof Pr, val: number) => { setV({ ...v, [k]: val }); setDirty(true); };
  const cell = (k: keyof Pr, label: string) => (v[k] !== undefined ? <input className="n" type="number" min={0} aria-label={label} value={v[k] as number} onChange={(e) => set(k, +e.target.value)} /> : null), m = v.listPriceUsdT - v.supplierPriceUsdT, pct = v.supplierPriceUsdT ? (100 * m) / v.supplierPriceUsdT : 0;
  return (
    <>
      <td>{cell("supplierPriceUsdT", "You pay, USD per ton")}{v.supplierPriceAltUsdT !== undefined && <div className="row" style={{ margin: "6px 0 0", gap: 6 }}>{cell("supplierPriceAltUsdT", "You pay with inner box")}<small className="mute">inner box</small></div>}</td>
      <td>{cell("listPriceUsdT", "Buyer pays, USD per ton")}{v.listPriceAltUsdT !== undefined && <div className="row" style={{ margin: "6px 0 0", gap: 6 }}>{cell("listPriceAltUsdT", "Buyer pays with inner box")}<small className="mute">inner box</small></div>}</td>
      <td data-v={pct}><b className={m <= 0 ? "bad" : ""}>{pct.toFixed(1)}%</b><div className="mute">USD {Math.round(m).toLocaleString("en-US")} a ton</div></td>
      <td className="num" data-v={m * 27}><b>USD {Math.round(m * 27).toLocaleString("en-US")}</b></td>
      <td><Save dirty={dirty} save={async () => { const j = await send(`/api/products/${p.id}`, v, "PATCH"); if (j) { setDirty(false); toast("Price saved"); r.refresh(); } return !!j; }} /></td>
    </>
  );
}

export function NegotiationBox({ productId, listFob, floor, withInner }: { productId: string; listFob: number; floor: number; withInner?: boolean }) {
  const [counter, setCounter] = useState<number>(Math.round(listFob * 0.95)), [round, setRound] = useState(1), [res, setRes] = useState<any>(null), [busy, setBusy] = useState(false);
  const lo = Math.round(Math.min(floor * 0.9, counter)), hi = Math.round(listFob * 1.03);
  return (
    <div className="card">
      <label className="field"><span>The buyer offers USD {counter} per ton FOB</span><input type="range" min={lo} max={hi} value={counter} onChange={(e) => { setCounter(+e.target.value); setRes(null); }} style={{ width: "100%", accentColor: counter < floor ? "var(--bad)" : "#1f8a4c", padding: 0, border: 0 }} /></label>
      <p className={counter < floor ? "bad" : "mute"}>{counter < floor ? `USD ${floor - counter} below your floor of ${floor}` : `USD ${counter - floor} above your floor of ${floor}`}. Your list price is {listFob}.</p>
      <div className="row"><label>Round <select value={round} onChange={(e) => setRound(+e.target.value)}>{[1, 2, 3, 4].map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
        <button className="btn" disabled={busy} onClick={async () => { setBusy(true); setRes(await send("/api/agents/negotiate", { productId, counterFob: counter, round, withInner })); setBusy(false); }}>What should I answer?</button></div>
      {res && <p role="status"><span className={"tag " + (res.decision === "accept" ? "ok" : res.decision === "decline" ? "high" : "medium")}>{res.decision}</span> <b>USD {res.offerFobUsdT}</b>. {res.message}</p>}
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
      <ActionButton url="/api/marketing/draft" body={{ kind, product }} label="Write a draft" done="The draft is on Today for your approval" />
    </div>
  );
}

export function SettingsForm({ s }: { s: Record<string, number> }) {
  const [v, setV] = useState(s), [dirty, setDirty] = useState(false), r = useRouter();
  const rows: [string, string, string, string][] = [["maxDiscountPct", "Largest discount", "off the list price in a negotiation", "%"], ["minMarkupPct", "Smallest markup", "over the supplier's price; nothing is sold below it", "%"], ["idrPerUsd", "Rupiah per dollar", "for supplier quotes in rupiah", "IDR"], ["bagKg", "Master box", "weight on the packing list", "kg"], ["largeOrderContainers40ft", "A large order starts at", "approving it needs a second confirmation", "× 40 ft"]];
  return (
    <div className="card">{rows.map(([k, name, help, unit]) => <label key={k} className="switch"><span>{name}<small>{help}</small></span><input className="n" type="number" step="any" min={0} value={v[k]} onChange={(e) => { setV({ ...v, [k]: +e.target.value }); setDirty(true); }} /><b className="mute" style={{ width: 52, fontWeight: 500 }}>{unit}</b></label>)}
      <div className="row"><Save dirty={dirty} save={async () => { const j = await send("/api/settings", v, "PATCH"); if (j) { setDirty(false); toast("Settings saved"); r.refresh(); } return !!j; }} /></div></div>
  );
}
/** Puts the sample data back. It wipes the business data, so it needs the word typed, and a copy is kept first. */
export function ResetBox({ real }: { real: string }) {
  const [t, setT] = useState(""), [busy, setBusy] = useState(false), r = useRouter(), ok = t.trim().toLowerCase() === "erase";
  return (
    <div className="card">
      <p>This removes {real} and puts the example data back. A copy of today&apos;s data is saved in <code>data/backups</code> first.</p>
      <div className="row"><label>Type <b>erase</b> to go on <input value={t} onChange={(e) => setT(e.target.value)} autoComplete="off" style={{ width: 120 }} /></label>
        <button className="btn no" disabled={!ok || busy} onClick={async () => { setBusy(true); const j = await send("/api/reset", { confirm: "erase" }); setBusy(false); if (j) { setT(""); toast(j.backup ? `Example data is back. Your copy: ${j.backup}` : "Example data is back"); r.refresh(); } }}>Erase and start over</button></div>
    </div>
  );
}

const SAMPLE_LEADS = `Company,Country,Website,Contact,Title,Email,Notes
Example Shisha Wholesale Ltd,United Arab Emirates,example-shisha.test,Sam Buyer,Purchasing Manager,sam@example-shisha.test,Importer of hookah charcoal by the container
Example Grill Import BV,Netherlands,,,Owner,info@example-grill.test,BBQ charcoal importer and distributor`;

export function LeadTools() {
  const [text, setText] = useState("");
  return (
    <details className="more card" id="import"><summary>Import leads from a list</summary>
      <p className="mute">Paste rows from Sales Navigator, an importer list, a marketplace or your own sheet. The first row names the columns (Company, Country, Website, Contact, Title, Email, LinkedIn, Notes). Companies you already have are skipped.</p>
      <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Company,Country,Website,Contact,Title,Email,Notes" aria-label="Rows to import" />
      <div className="row"><ActionButton url="/api/leads/import" body={{ text }} label="Import and score" done={(j) => `${j.added} added, ${j.duplicates} already there`} onDone={() => setText("")} /><button className="btn alt" onClick={() => setText(SAMPLE_LEADS)}>Try an example</button><ActionButton url="/api/leads/rescore" label="Score all leads again" alt done="All leads scored again" /></div>
    </details>
  );
}

export function LeadStatusForm({ id, status, notes }: { id: string; status: string; notes: string }) {
  const [st, setSt] = useState(status), [nt, setNt] = useState(notes), [dirty, setDirty] = useState(false), r = useRouter();
  return (
    <div>
      <div className="chips" role="group" aria-label="Status">{["new", "verified", "contacted", "replied", "rfq", "won", "lost", "skip"].map((x) => <button key={x} type="button" className="chip" aria-pressed={st === x} onClick={() => { setSt(x); setDirty(true); }}>{x === "rfq" ? "asked for a price" : x}</button>)}</div>
      <textarea value={nt} onChange={(e) => { setNt(e.target.value); setDirty(true); }} style={{ minHeight: 90, marginTop: 10 }} aria-label="Notes" placeholder="Notes for yourself" />
      <Save dirty={dirty} save={async () => { const j = await send(`/api/leads/${id}`, { status: st, notes: nt }, "PATCH"); if (j) { setDirty(false); toast("Lead saved"); r.refresh(); } return !!j; }} />
    </div>
  );
}

export function AddSupplier() {
  const blank = { name: "", region: "", categories: [] as string[], role: "primary", capacityTPerMonth: 50, leadDays20ft: 10, leadDays40ft: 14, packingDays: 4, reliability: 0.8, paymentTerms: "" };
  const [v, setV] = useState(blank), r = useRouter(), set = (k: string, val: unknown) => setV({ ...v, [k]: val } as typeof blank);
  const lines: [string, string][] = [["coconut", "Coconut shisha"], ["sawdust", "Sawdust"], ["hardwood", "Hardwood"]], N = (k: keyof typeof blank, label: string, more = {}) => <label><span>{label}</span><input type="number" min={0} value={v[k] as number} onChange={(e) => set(k, +e.target.value)} {...more} /></label>;
  return (
    <details className="more card"><summary>Add a supplier</summary>
      <form className="form-grid" style={{ marginTop: 12 }} onSubmit={async (e) => { e.preventDefault(); const j = await send("/api/suppliers", v); if (j) { setV(blank); toast(`Added ${v.name}`); r.refresh(); } }}>
        <label><span>Name</span><input required value={v.name} onChange={(e) => set("name", e.target.value)} /></label><label><span>Region</span><input value={v.region} onChange={(e) => set("region", e.target.value)} placeholder="Central Java" /></label>
        <label><span>Role</span><select value={v.role} onChange={(e) => set("role", e.target.value)}><option value="primary">First choice</option><option value="backup">Backup</option></select></label>
        <fieldset className="wide"><legend>Supplies</legend><div className="chips">{lines.map(([id, name]) => <button type="button" key={id} className="chip" aria-pressed={v.categories.includes(id)} onClick={() => set("categories", v.categories.includes(id) ? v.categories.filter((x) => x !== id) : [...v.categories, id])}>{name}</button>)}</div></fieldset>
        {N("capacityTPerMonth", "Tons a month")}{N("leadDays20ft", "Days for a 20 ft")}{N("leadDays40ft", "Days for a 40 ft")}{N("packingDays", "Packing days")}{N("reliability", "On time (0 to 1)", { step: 0.05, max: 1 })}
        <label><span>Payment terms</span><input placeholder="30% first, 70% before loading" value={v.paymentTerms} onChange={(e) => set("paymentTerms", e.target.value)} /></label>
        <button className="btn">Add supplier</button>
      </form>
    </details>
  );
}
