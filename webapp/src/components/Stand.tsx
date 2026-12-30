"use client";
/** Where a company stands, as a list the owner can change, and the button for a letter he sent himself. */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CHOICES, STAND, type Contact, type Stand } from "@/lib/sales/stand";
import { dayOf } from "@/lib/format";
import { ActionButton, send } from "./Actions";
import { toast } from "./Shell";
import { LetterView } from "./Letter";

const after = (j: { status?: string; nextAction?: string }, name: string) => (j.status === "contacted" ? `${name} is under Contacted now.${j.nextAction ? ` KCMAS writes the next letter on ${dayOf(j.nextAction)}, if they have not answered.` : ""}` : j.status === "new" || j.status === "verified" ? `${name} is back on the Lead finder page.` : `${name}: ${STAND[j.status as Stand]}`);
/** The first choice says where it stands now; the others are what the owner can say about it. */
export function StandList({ id, name, stand }: { id: string; name: string; stand: Stand }) {
  const [busy, setBusy] = useState(false), r = useRouter(), first = (CHOICES as readonly string[]).includes(stand) ? "new" : stand;
  return <select className={`stand ${stand}`} value={stand} disabled={busy} aria-label={`Where ${name} stands`} onChange={async (e) => { const v = e.target.value; if (v === stand) return; setBusy(true); const j = await send(`/api/leads/${id}`, { status: v === first ? "new" : v }, "PATCH"); setBusy(false); if (j) { toast(after(j, name)); r.refresh(); } }}>
    <option value={first}>{STAND[first as Stand]}</option>{CHOICES.map((x) => <option key={x} value={x}>{STAND[x]}</option>)}
  </select>;
}
export function SentIt({ id, name, step }: { id: string; name: string; step: number }) {
  const [busy, setBusy] = useState(false), r = useRouter();
  return <button type="button" className="btn go" disabled={busy} onClick={async () => { setBusy(true); const j = await send(`/api/leads/${id}/sent`, { step }); setBusy(false); if (j) { toast(after(j, name)); r.refresh(); } }}>{busy ? "Working…" : "I sent it"}</button>;
}
/** An address the owner found himself, for instance on their website. With it KCMAS can send the letter where the country allows it. */
export function AddMail({ id }: { id: string }) {
  const [v, setV] = useState(""), [busy, setBusy] = useState(false), r = useRouter();
  return <form className="row" style={{ flexBasis: "100%", margin: 0 }} onSubmit={async (e) => { e.preventDefault(); if (!v.trim()) return; setBusy(true); const j = await send(`/api/leads/${id}`, { email: v }, "PATCH"); setBusy(false); if (j) { toast("Address saved"); r.refresh(); } }}>
    <label className="mute" style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>Found their e-mail address? <input type="email" value={v} onChange={(e) => setV(e.target.value)} placeholder="info@company.com" style={{ width: 220 }} /></label><button className="btn sm alt" disabled={busy || !v.trim()}>Save</button><ActionButton url={`/api/leads/${id}/scan`} label="Look on their website" alt done={(j) => (j.email ? `Found: ${j.email}` : "No address on their website")} /></form>;
}
/** The letter that went out, opened from the list. */
export function LetterPeek({ c, name }: { c: Contact; name: string }) {
  const [open, setOpen] = useState(false); if (!c.body) return null;
  return <><button type="button" className="btn sm alt" onClick={() => setOpen(true)}>Show the letter</button>{open && <dialog className="viewer paper" ref={(d) => { if (d && !d.open) d.showModal(); }} onClose={() => setOpen(false)} onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }} aria-label={`Letter to ${name}`}>
    <LetterView l={{ way: "none", to: c.to ?? name, subject: c.subject ?? "", body: c.body }} /><div className="row"><button type="button" className="btn sm alt" autoFocus onClick={() => setOpen(false)}>Close</button></div></dialog>}</>;
}
