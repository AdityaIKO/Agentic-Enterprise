"use client";
/** One supplier: what is on file, and behind "Edit" a form in which everything can be changed. The same form adds a new one. */
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Supplier } from "@/lib/types";
import { LINES, type Part } from "@/lib/suppliers";
import { send } from "./Actions";
import { toast } from "./Shell";

type Grade = { id: string; name: string };
type Form = Omit<Supplier, "id" | "rest" | "role"> & { rest: string; grades: Record<string, Part> };
const EMPTY: Form = { name: "", region: "", categories: [], capacityTPerMonth: 50, leadDays20ft: 10, leadDays40ft: 14, packingDays: 4, reliability: 0.8, paymentTerms: "", active: true, contact: "", phone: "", email: "", notes: "", rest: "", grades: {} };

function SupplierForm({ id, start, grades, close }: { id?: string; start: Form; grades: Grade[]; close: () => void }) {
  const [v, setV] = useState(start), [busy, setBusy] = useState(false), [sure, setSure] = useState(false), r = useRouter(), set = (x: Partial<Form>) => setV({ ...v, ...x });
  const T = (k: "name" | "region" | "contact" | "phone" | "email" | "paymentTerms", label: string, hint: string, type = "text") => <label><span>{label}</span><input type={type} value={v[k] ?? ""} placeholder={hint} onChange={(e) => set({ [k]: e.target.value })} /></label>;
  const N = (k: "capacityTPerMonth" | "leadDays20ft" | "leadDays40ft" | "packingDays", label: string) => <label><span>{label}</span><input type="number" min={0} inputMode="numeric" value={Number.isNaN(v[k]) ? "" : v[k]} onChange={(e) => set({ [k]: e.target.valueAsNumber })} /></label>;
  return (
    <form className="form-grid" style={{ marginTop: 16 }} onSubmit={async (e) => {
      e.preventDefault(); if ([v.capacityTPerMonth, v.leadDays20ft, v.leadDays40ft, v.packingDays, v.reliability].some(Number.isNaN)) return toast("A number is missing.", "bad");
      setBusy(true); const j = await send(id ? `/api/suppliers/${id}` : "/api/suppliers", v, id ? "PATCH" : "POST"); setBusy(false); if (j) { toast(id ? `${v.name} saved` : `${v.name} added`); close(); r.refresh(); }
    }}>
      {T("name", "Name", "The company's real name")}{T("region", "Where", "Town and province")}{T("paymentTerms", "Payment terms", "30% first, 70% before loading")}
      {T("contact", "Contact person", "Name")}{T("phone", "Phone or WhatsApp", "+62 ...", "tel")}{T("email", "E-mail", "name@company.com", "email")}
      <fieldset className="wide"><legend>What they make</legend><div className="chips">{LINES.map(([k, name]) => <button type="button" key={k} className="chip" aria-pressed={v.categories.includes(k)} onClick={() => set({ categories: v.categories.includes(k) ? v.categories.filter((x) => x !== k) : [...v.categories, k] })}>{name}</button>)}</div></fieldset>
      {N("capacityTPerMonth", "Tons a month")}{N("leadDays20ft", "Days to make a 20 ft")}{N("leadDays40ft", "Days to make a 40 ft")}{N("packingDays", "Packing days")}
      <label><span>On time, out of 100</span><input type="number" min={0} max={100} value={Number.isNaN(v.reliability) ? "" : Math.round(v.reliability * 100)} onChange={(e) => set({ reliability: e.target.valueAsNumber / 100 })} /></label>
      <label><span>14 days&apos; rest before packing</span><select value={v.rest} onChange={(e) => set({ rest: e.target.value })}><option value="">Not asked yet</option><option value="in">Already in the days</option><option value="add">Not in them: add 14 days</option></select></label>
      <fieldset className="wide"><legend>What you buy from them</legend><p className="mute" style={{ margin: "0 0 8px" }}>A purchase order goes to the first choice. The backup steps in when the first choice cannot deliver in time.</p>
        <div className="form-grid">{grades.map((g) => <label key={g.id}><span style={{ fontWeight: 500 }}>{g.name}</span><select value={v.grades[g.id] ?? ""} onChange={(e) => set({ grades: { ...v.grades, [g.id]: e.target.value as Part } })}><option value="">Not from them</option><option value="first">First choice</option><option value="backup">Backup</option></select></label>)}</div></fieldset>
      <label className="wide"><span>Notes</span><textarea value={v.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} style={{ minHeight: 70 }} placeholder="Anything you want to remember" /></label>
      <div className="row wide" style={{ margin: 0 }}><button className="btn go" disabled={busy}>{busy ? "Saving…" : id ? "Save" : "Add this supplier"}</button><button type="button" className="btn alt" onClick={close}>Cancel</button>
        {id && <button type="button" className={`btn ${sure ? "go" : "no"}`} style={{ marginInlineStart: "auto" }} disabled={busy} onClick={async () => { if (!sure) { setSure(true); setTimeout(() => setSure(false), 6000); return; } setBusy(true); const j = await send(`/api/suppliers/${id}`, {}, "DELETE"); setBusy(false); setSure(false); if (j) { toast(`${j.name} removed`); r.refresh(); } }}>{sure ? "Yes, remove it" : "Remove"}</button>}</div>
    </form>
  );
}

export function SupplierCard({ p, parts, grades, usedT, example }: { p: Supplier; parts: Record<string, Part>; grades: Grade[]; usedT: number; example: boolean }) {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), r = useRouter(), terms = p.paymentTerms && !/^not entered$/i.test(p.paymentTerms) ? p.paymentTerms : "", where = /^not entered$/i.test(p.region) ? "" : p.region, of = (x: Part) => grades.filter((g) => parts[g.id] === x).map((g) => g.name);
  const Fact = ({ t, children }: { t: string; children: React.ReactNode }) => <div><dt>{t}</dt><dd>{children}</dd></div>;
  return (
    <article className="card" style={p.active || open ? undefined : { opacity: 0.6 }}>
      <div className="row" style={{ marginTop: 0 }}><b style={{ fontSize: 17 }}>{p.name}</b>{example && <span className="tag medium">example, enter the real one</span>}{!p.active && <span className="tag">not in use</span>}{!terms && p.active && <span className="tag medium">payment terms missing</span>}
        <span className="row" style={{ margin: 0, marginInlineStart: "auto" }}><label><input type="checkbox" checked={p.active} disabled={busy} onChange={async (e) => { setBusy(true); const on = e.target.checked, j = await send(`/api/suppliers/${p.id}`, { active: on }, "PATCH"); setBusy(false); if (j) { toast(on ? `${p.name} is in use again` : `${p.name} gets no new orders`); r.refresh(); } }} /> In use</label>{!open && <button className="btn alt" onClick={() => setOpen(true)}>Edit</button>}</span></div>
      {open ? <SupplierForm id={p.id} grades={grades} close={() => setOpen(false)} start={{ ...EMPTY, ...p, region: where, paymentTerms: terms, rest: p.rest ?? "", grades: parts }} />
        : <><p className="mute" style={{ margin: "0 0 12px" }}>{[where, p.categories.map((c) => LINES.find(([k]) => k === c)?.[1] ?? c).join(", "), p.contact, p.phone, p.email].filter(Boolean).join(" · ")}</p>
          <dl className="facts"><Fact t="Tons a month">{p.capacityTPerMonth}{usedT > 0 && <small> {usedT} t in open orders</small>}</Fact><Fact t="Days, 20 ft and 40 ft">{p.leadDays20ft} and {p.leadDays40ft}{p.rest === "add" && <small> plus 14 days of rest</small>}{!p.rest && <small> rest of 14 days: not asked yet</small>}</Fact><Fact t="Packing">{p.packingDays} days</Fact><Fact t="On time">{Math.round(p.reliability * 100)}%</Fact><Fact t="Payment">{terms || "-"}</Fact></dl>
          <p className="small" style={{ margin: "12px 0 0" }}>{of("first").length > 0 && <><b>First choice:</b> {of("first").join(", ")}. </>}{of("backup").length > 0 && <><b>Backup:</b> {of("backup").join(", ")}.</>}{!of("first").length && !of("backup").length && <span className="warn">You buy no grade from them yet. Press Edit and choose which.</span>}</p>{p.notes && <p className="mute small" style={{ margin: "8px 0 0", whiteSpace: "pre-line" }}>{p.notes}</p>}</>}
    </article>
  );
}
export function AddSupplier({ grades }: { grades: Grade[] }) {
  const [open, setOpen] = useState(false);
  return open ? <article className="card pending"><b style={{ fontSize: 17 }}>New supplier</b><SupplierForm start={EMPTY} grades={grades} close={() => setOpen(false)} /></article> : <button className="btn" onClick={() => setOpen(true)}>Add a supplier</button>;
}
