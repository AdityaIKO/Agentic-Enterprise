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
      <input value={v} onChange={(e) => setV(e.target.value)} aria-label={`Countries for ${campaign}`} style={{ minWidth: 200 }} />
      {v !== countries.join(", ") && <ActionButton url="/api/ads/countries" body={{ campaign, countries: v }} label="Save" alt />}
    </span>
  );
}

/** What one channel cost and brought, typed in by you. */
export function ChannelEditor({ c }: { c: { id: string; name: string; spendUsd: number; qualifiedRfqs: number } }) {
  const [v, setV] = useState(c), [busy, setBusy] = useState(false), r = useRouter(), dirty = v.spendUsd !== c.spendUsd || v.qualifiedRfqs !== c.qualifiedRfqs;
  return <><td className="num"><input className="n" type="number" min={0} aria-label={`Spent on ${c.name}, USD`} value={v.spendUsd} onChange={(e) => setV({ ...v, spendUsd: +e.target.value })} /></td><td className="num"><input className="n" type="number" min={0} aria-label={`Serious inquiries from ${c.name}`} value={v.qualifiedRfqs} onChange={(e) => setV({ ...v, qualifiedRfqs: +e.target.value })} style={{ width: 76 }} />{dirty && <button className="btn sm" style={{ marginInlineStart: 8 }} disabled={busy} onClick={async () => { setBusy(true); const j = await send("/api/channels", v, "PATCH"); setBusy(false); if (j) { toast(`${c.name} saved`); r.refresh(); } }}>Save</button>}</td></>;
}
