"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

const CHOICES = [{ v: "coconut", l: "Coconut shisha" }, { v: "bbq-coconut", l: "Coconut BBQ" }, { v: "hardwood", l: "Hardwood" }, { v: "sawdust", l: "Sawdust" }];

/** "Needs clarification": the owner sets the product with one click, or enters the quantity the buyer gave elsewhere. */
export function ClarifyBox({ id, missing }: { id: string; missing: string[] }) {
  const [qty, setQty] = useState(""), [box, setBox] = useState("40ft"), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const r = useRouter();
  const send = async (body: Record<string, unknown>) => {
    setBusy(true); setErr("");
    const res = await fetch(`/api/inquiries/${id}/clarify`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({})); setBusy(false);
    if (!res.ok) setErr(j.error || "Failed"); else r.refresh();
  };
  return (
    <div>
      {missing.includes("product") && <p>Correct product: {CHOICES.map((c) => <button key={c.v} className="btn alt" disabled={busy} onClick={() => send({ category: c.v })} style={{ marginRight: 6 }}>{c.l}</button>)}</p>}
      {missing.includes("quantity") && (
        <p>Quantity: <input value={qty} onChange={(e) => setQty(e.target.value)} placeholder="tons" style={{ width: 80 }} /> <select value={box} onChange={(e) => setBox(e.target.value)}><option>20ft</option><option>40ft</option></select>{" "}
          <button className="btn alt" disabled={busy || !qty} onClick={() => send({ qtyT: qty, container: box })}>Save</button></p>
      )}
      {err && <p className="bad">{err}</p>}
    </div>
  );
}
