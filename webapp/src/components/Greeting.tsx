"use client";
import { useEffect, useState } from "react";

type V = { lang: string; label: string; text: string };

/** The automatic first WhatsApp reply: one fixed wording per language, approved here once. */
export function GreetingCard() {
  const [vs, setVs] = useState<V[]>([]), [on, setOn] = useState(false), [can, setCan] = useState(false), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { fetch("/api/settings/greeting").then((r) => r.json()).then((j) => { setVs(j.variants); setOn(j.on); setCan(j.canSend); }).catch(() => setMsg("Could not load.")); }, []);
  const set = (i: number, k: keyof V, x: string) => setVs(vs.map((v, j) => (j === i ? { ...v, [k]: x } : v)));
  const save = async (next: boolean) => {
    setBusy(true); const r = await fetch("/api/settings/greeting", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ on: next, variants: vs }) }); const j = await r.json(); setBusy(false);
    if (!r.ok) return setMsg(j.error); setOn(j.on); setMsg(j.on ? (j.canSend ? "Saved and ON: new WhatsApp buyers get this reply within seconds." : "Saved and ON, but sending is not set up yet (WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID in .env).") : "Saved. The automatic first reply is off.");
  };
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <p className="mute">The one message KCMAS sends without asking you each time: a reply within seconds to a buyer&apos;s first WhatsApp message. It keeps the lead warm and, for buyers from a Click-to-WhatsApp ad, opens Meta&apos;s free window. The language is picked by rules (ad opener, the buyer&apos;s language, phone country), English otherwise. It may hold no digits, currency or promises, so it can never state a price, quantity, date or discount. Everything after it is a draft you approve. Status: <b>{on ? "ON" : "off"}</b>{can ? "" : " · sending not set up"}.</p>
      {vs.map((v, i) => (
        <div key={i} style={{ display: "grid", gap: 4 }}>
          <div className="row" style={{ gap: 8 }}>
            <input value={v.label} onChange={(e) => set(i, "label", e.target.value)} aria-label="Language name" style={{ width: 140 }} />
            <input value={v.lang} onChange={(e) => set(i, "lang", e.target.value)} aria-label="Language code" style={{ width: 70 }} />
            <button className="btn alt" onClick={() => setVs(vs.filter((_, j) => j !== i))} disabled={vs.length < 2}>Remove</button>
          </div>
          <textarea rows={3} value={v.text} onChange={(e) => set(i, "text", e.target.value)} aria-label={`First reply in ${v.label}`} dir={/[؀-ۿ]/.test(v.text) ? "rtl" : "ltr"} />
        </div>
      ))}
      <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <button className="btn alt" onClick={() => setVs([...vs, { lang: "", label: "", text: "" }])}>Add a language</button>
        <button className="btn" disabled={busy} onClick={() => save(true)}>Approve and turn on</button>
        <button className="btn alt" disabled={busy} onClick={() => save(false)}>Save, keep off</button>
        {msg && <span className="mute">{msg}</span>}
      </div>
    </div>
  );
}
