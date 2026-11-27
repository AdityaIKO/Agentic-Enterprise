"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ActionButton } from "./Actions";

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
