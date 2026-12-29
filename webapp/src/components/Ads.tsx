"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ActionButton, send } from "./Actions";
import { toast } from "./Shell";

/** Upload an Ads Manager or Google Ads CSV export. The file is read in the browser and sent to this app only. */
export function AdImport() {
  const [msg, setMsg] = useState(""), [busy, setBusy] = useState(false), r = useRouter();
  return (
    <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      <label className="btn alt" style={{ cursor: "pointer" }}>
        {busy ? "Importing..." : "Import a CSV export"}
        <input type="file" accept=".csv,text/csv" style={{ display: "none" }} disabled={busy} onChange={async (e) => {
          const f = e.target.files?.[0]; if (!f) return; setBusy(true); setMsg("");
          const text = await f.text();
          const res = await fetch("/api/ads/import", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, name: f.name }) });
          const j = await res.json().catch(() => ({})); setBusy(false); e.target.value = "";
          setMsg(res.ok ? `Imported ${j.added} rows from ${j.source === "meta" ? "Ads Manager" : "Google Ads"}, ${j.from} to ${j.to}${j.replaced ? ` (${j.replaced} older rows for the same days replaced)` : ""}.${j.warnings?.length ? " " + j.warnings.join(" ") : ""}` : j.error || "Import failed.");
          if (res.ok) r.refresh();
        }} />
      </label>
      {msg && <span className="mute">{msg}</span>}
    </div>
  );
}

export function CountriesEditor({ campaign, countries }: { campaign: string; countries: string[] }) {
  const [v, setV] = useState(countries.join(", "));
  return (
    <span className="row" style={{ gap: 6 }}>
      <input value={v} onChange={(e) => setV(e.target.value)} aria-label={`Countries for ${campaign}`} style={{ width: 260 }} />
      {v !== countries.join(", ") && <ActionButton url="/api/ads/countries" body={{ campaign, countries: v }} label="Save" alt />}
    </span>
  );
}

/** What one place cost and brought, typed in by the owner. */
export function ChannelEditor({ c }: { c: { id: string; name: string; spendIdr: number; qualifiedRfqs: number } }) {
  const [v, setV] = useState(c), [busy, setBusy] = useState(false), r = useRouter(), dirty = v.spendIdr !== c.spendIdr || v.qualifiedRfqs !== c.qualifiedRfqs;
  return <><td className="num"><span className="row" style={{ margin: 0, justifyContent: "flex-end", flexWrap: "nowrap" }}>Rp <input className="n" type="number" min={0} step={10000} aria-label={`Spent on ${c.name}, rupiah`} value={v.spendIdr} onChange={(e) => setV({ ...v, spendIdr: +e.target.value })} style={{ width: 140 }} /></span></td><td className="num"><input className="n" type="number" min={0} aria-label={`Serious inquiries from ${c.name}`} value={v.qualifiedRfqs} onChange={(e) => setV({ ...v, qualifiedRfqs: +e.target.value })} style={{ width: 76 }} /></td><td className="num">{dirty ? <button className="btn sm" disabled={busy} onClick={async () => { setBusy(true); const j = await send("/api/channels", v, "PATCH"); setBusy(false); if (j) { toast(`${c.name} saved`); r.refresh(); } }}>Save</button> : <button className="btn sm no" disabled={busy} onClick={async () => { if (c.spendIdr + c.qualifiedRfqs > 0 && !confirm(`Remove ${c.name} and its numbers?`)) return; setBusy(true); const j = await send("/api/channels", { id: c.id }, "DELETE"); setBusy(false); if (j) { toast(`${c.name} removed`); r.refresh(); } }}>Remove</button>}</td></>;
}
export function AddChannel() {
  const [name, setName] = useState(""), [busy, setBusy] = useState(false), r = useRouter();
  return <form className="row" onSubmit={async (e) => { e.preventDefault(); setBusy(true); const j = await send("/api/channels", { name }); setBusy(false); if (j) { setName(""); toast("Added: now type what it cost and brought"); r.refresh(); } }}><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Alibaba listing, a trade fair, a directory" aria-label="Another place where you spend money" style={{ width: 320 }} /><button className="btn alt" disabled={busy || name.trim().length < 2}>Add</button></form>;
}

export function PickAccount({ now, all }: { now?: string; all: { id: string; name: string; currency: string }[] }) {
  const [busy, setBusy] = useState(false), r = useRouter();
  return <label className="row" style={{ marginTop: 8 }}>Ad account <select value={now} disabled={busy} onChange={async (e) => { setBusy(true); const j = await send("/api/ads/live", { act: "account", account: e.target.value }); setBusy(false); if (j) toast(j.note); r.refresh(); }}>{all.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}</select></label>;
}
/** The script for Google Ads, one press to copy. */
export function CopyScript({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return <span className="row"><button className="btn" onClick={async () => { try { await navigator.clipboard.writeText(text); setDone(true); toast("Copied. Now paste it in Google Ads."); } catch { toast("The browser did not allow copying. Open the text below and copy it by hand.", "bad"); } }}>{done ? "Copied" : "Copy the script"}</button><ActionButton url="/api/ads/live" body={{ act: "key" }} label="Make a new key" ask="Yes, the old script stops" alt done="New key made. Copy the script again and replace the old one." onDone={() => setDone(false)} /></span>;
}
