"use client";
import { useState } from "react";
import { ActionButton } from "./Actions";

/** Stage by hand (a correction, with an optional reason) and the owner's own status note. */
export function LeadEditor({ id, stage, note, stages }: { id: string; stage: string; note?: string; stages: [string, string][] }) {
  const [st, setSt] = useState(stage), [n, setN] = useState(note ?? ""), [why, setWhy] = useState("");
  return (
    <div className="row" style={{ alignItems: "center", gap: 6, flexWrap: "wrap" }}>
      <select value={st} onChange={(e) => setSt(e.target.value)} aria-label="Stage">{stages.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      {st !== stage && <input value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Why (optional)" aria-label="Why the stage changes" style={{ width: 160 }} />}
      <input value={n} onChange={(e) => setN(e.target.value)} placeholder="Your status note" aria-label="Your status note" style={{ flex: 1, minWidth: 180 }} />
      <ActionButton url={`/api/registry/${id}`} body={{ stage: st !== stage ? st : undefined, note: n, why }} label="Save" alt />
    </div>
  );
}

export function LinkPicker({ kind, id, options }: { kind: "inquiry" | "order"; id: string; options: [string, string][] }) {
  const [v, setV] = useState("");
  return (
    <span className="row" style={{ gap: 6 }}>
      <select value={v} onChange={(e) => setV(e.target.value)} aria-label={`Lead for ${id}`}><option value="">Choose the lead...</option>{options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      {v ? <ActionButton url="/api/registry/link" body={{ kind, id, leadId: v }} label="Link" alt /> : null}
    </span>
  );
}
