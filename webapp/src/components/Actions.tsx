"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Proposal } from "@/lib/types";
import { toast } from "./Shell";
import { Icon } from "./Icon";
import { gmailLink, type Letter } from "@/lib/sales/letter";
import { afterYes, LetterView } from "./Letter";
import { REJECT_CODES, editableText, type RejectCode } from "@/lib/feedback-shared";

/** Sends a change to the server. Returns the answer, or null after showing what went wrong. Nothing says "saved" unless the server said so. */
export async function send(url: string, body: unknown = {}, method = "POST"): Promise<any | null> {
  try {
    const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), j = await res.json().catch(() => ({}));
    if (res.ok) return j; toast(j.error || "That did not work. Try again.", "bad"); return null;
  } catch { toast("No connection to KCMAS. Check that the app is running, then try again.", "bad"); return null; }
}
/** Opens a page after the server said yes. The browser only allows a new tab during the click itself, so an empty one is opened first and closed again when it was a no. */
export interface Then { href: string; copy?: string }
/** One button, one action. then: a page that opens once it worked. ask: a second click is needed, for steps that are hard to undo. done: what to say when it worked; {name} is filled from the answer. */
export function ActionButton({ url, body, label, alt, kind = "", ask, done, onDone, then }: { url: string; body?: unknown; label: string; alt?: boolean; kind?: "" | "go" | "no" | "sm"; ask?: string; done?: string | ((j: any) => string); onDone?: (j: any) => void; then?: Then }) {
  const [busy, setBusy] = useState(false), [sure, setSure] = useState(false), r = useRouter();
  useEffect(() => { if (!sure) return; const t = setTimeout(() => setSure(false), 6000); return () => clearTimeout(t); }, [sure]);
  return <button className={`btn ${alt ? "alt" : ""} ${sure ? "go" : kind}`} disabled={busy} aria-busy={busy} onClick={async () => {
    if (ask && !sure) return setSure(true);
    if (then?.copy) void navigator.clipboard?.writeText(then.copy).catch(() => undefined); const tab = then ? window.open("", "_blank") : null;
    setSure(false); setBusy(true); const j = await send(url, body); setBusy(false); if (tab) { if (j) { tab.opener = null; tab.location.href = then!.href; } else tab.close(); }
    if (j) { const t = typeof done === "function" ? done(j) : done?.replace(/\{(\w+)\}/g, (_, k) => String(j[k] ?? "")); if (t) toast(t); onDone?.(j); r.refresh(); }
  }}>{busy ? "Working…" : sure ? ask : label}</button>;
}

/** What the yes button of a letter says and opens. Where a call has to come first (Germany), it opens nothing. */
const goLabel = (l?: Letter) => (!l || l.ask || !l.href ? "Approve" : l.way === "gmail" ? "Approve and open in Gmail" : l.way === "form" ? "Approve and open their website" : "Approve and open LinkedIn");
const go = (l?: Letter, body = "", subject = l?.subject ?? ""): Then | undefined => (!l || l.ask || !l.href ? undefined : l.way === "gmail" ? { href: gmailLink(l.to, subject, body) } : { href: l.href, copy: body });

type CardP = { id: string; agent: string; title: string; summary: string; detail?: string; level: number; large?: boolean; action: { type: string; data: unknown }; redraftOf?: string; pictures?: { src: string; name: string }[]; letter?: Letter };
/** Approve, edit and approve, or reject with a reason. A rejection with a reason goes back to the agent for one redraft where that makes sense. */
export function ProposalCard({ p }: { p: CardP }) {
  const [ok, setOk] = useState(false);
  const [mode, setMode] = useState<"" | "edit" | "reject">("");
  const editable = editableText(p as Proposal);
  const [text, setText] = useState(editable ?? "");
  const [code, setCode] = useState<RejectCode | "">("");
  const [why, setWhy] = useState(""), [mail, setMail] = useState({ subject: p.letter?.subject ?? "", body: p.letter?.body ?? "" }), l = p.letter, [yes, setYes] = useState<{ agreed?: boolean; seen?: boolean }>({});
  const mailer = l?.send && !l.send.no && !l.wrong ? l.send : undefined, ready = !!mailer && (!mailer.need.agreed || !!yes.agreed) && (!mailer.need.seen || !!yes.seen);
  const approveBlocked = p.large && !ok;
  return (
    <article className="card pending decide" id={p.id}>
      <div className="meta"><span>{p.agent}</span>{p.large && <span className="tag high">Large order</span>}{p.redraftOf && <span className="tag">Second try of {p.redraftOf}</span>}<span style={{ marginInlineStart: "auto" }}>{p.id}</span></div>
      <h4>{p.title}</h4>
      <p className="mute" style={{ whiteSpace: "pre-line" }}>{l ? p.summary.replace(/^Send to:.*\n?/m, "") : p.summary}</p>
      {!!p.pictures?.length && <a href="/content" className="thumbs" aria-label="Look at the posts">{p.pictures.map((x) => <span key={x.src} className="thumb" style={{ width: 104, height: 142 }}><img src={x.src} alt={x.name} /></span>)}</a>}
      {l ? <>{l.wrong && <p className="warn"><b>Do not send this one.</b> {l.wrong}</p>}{l.ask && <p className="warn">{l.ask}</p>}{l.note && <p className="mute">{l.note}</p>}<LetterView l={l} edit={mode === "edit" ? { ...mail, set: setMail } : undefined} /><p className="mute small">{afterYes(l)}</p></> : mode === "edit" ? <textarea value={text} onChange={(e) => setText(e.target.value)} style={{ minHeight: 200 }} aria-label="Edit the draft" /> : p.detail && <pre dir="auto">{p.detail}</pre>}
      {mailer && mode !== "reject" && (["agreed", "seen"] as const).map((k) => mailer.need[k] && <label className="confirm" key={k}><input type="checkbox" checked={!!yes[k]} onChange={(e) => setYes({ ...yes, [k]: e.target.checked })} /> <span>{mailer.need[k]}.</span></label>)}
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
          {l?.wrong ? <button className="btn go" disabled title="It is written again">Approve</button> : mailer ? <>{ready ? <ActionButton url={`/api/proposals/${p.id}`} body={{ decision: "approved", send: yes }} label="Approve and send" kind="go" done={`Planned: ${p.title}`} /> : <button className="btn go" disabled title="Tick the line above first">Approve and send</button>}<ActionButton url={`/api/proposals/${p.id}`} body={{ decision: "approved" }} label="Approve, I send it myself" alt done={`Approved: ${p.title}`} then={go(l, l?.body)} /></> : approveBlocked ? <button className="btn go" disabled title="Tick the check above first">Approve</button> : <ActionButton url={`/api/proposals/${p.id}`} body={{ decision: "approved", confirmLarge: ok }} label={p.pictures?.length ? "OK to post" : goLabel(l)} kind="go" done={`Approved: ${p.title}`} then={go(l, l?.body)} />}{!!p.pictures?.length && <a className="btn alt" href="/content">Look or change</a>}
          {editable !== undefined && <button className="btn alt" onClick={() => setMode("edit")}>Edit first</button>}
          <button className="btn no" onClick={() => setMode("reject")}>Reject</button>
        </>}
        {mode === "edit" && <>
          {mailer && (ready ? <ActionButton url={`/api/proposals/${p.id}`} body={{ decision: "approved", send: yes, editedText: `Subject: ${mail.subject.replace(/\s+/g, " ").trim()}\n\n${mail.body.trim()}` }} label="Approve my version and send" kind="go" done="Planned with your changes" /> : <button className="btn go" disabled title="Tick the line above first">Approve my version and send</button>)}
          <ActionButton url={`/api/proposals/${p.id}`} body={{ decision: "approved", confirmLarge: ok, editedText: l ? `Subject: ${mail.subject.replace(/\s+/g, " ").trim()}\n\n${mail.body.trim()}` : text }} label={mailer ? "Approve, I send it myself" : l ? goLabel(l) : "Approve my version"} kind={mailer ? "" : "go"} alt={!!mailer} done="Approved with your changes" then={go(l, mail.body, mail.subject)} />
          <button className="btn alt" onClick={() => { setMode(""); setText(editable ?? ""); setMail({ subject: l?.subject ?? "", body: l?.body ?? "" }); }}>Cancel</button>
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
/** Starts over. It wipes the business data, so it needs the word typed, and a copy is kept first. */
export function ResetBox({ real }: { real: string }) {
  const [t, setT] = useState(""), [ex, setEx] = useState(false), [busy, setBusy] = useState(false), r = useRouter(), ok = t.trim().toLowerCase() === "erase";
  return (
    <div className="card">
      <p>This removes {real} and starts empty. A copy of today&apos;s data is saved in <code>data/backups</code> first.</p>
      <label className="row"><input type="checkbox" checked={ex} onChange={(e) => setEx(e.target.checked)} /> Start with made-up example orders, to try things out</label>
      <div className="row"><label>Type <b>erase</b> to go on <input value={t} onChange={(e) => setT(e.target.value)} autoComplete="off" style={{ width: 120 }} /></label>
        <button className="btn no" disabled={!ok || busy} onClick={async () => { setBusy(true); const j = await send("/api/reset", { confirm: "erase", examples: ex }); setBusy(false); if (j) { setT(""); toast(`${ex ? "Example data is back" : "KCMAS is empty now"}.${j.backup ? ` Your copy: ${j.backup}` : ""}`); r.refresh(); } }}>Erase and start over</button></div>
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

