"use client";
/** Letters KCMAS sends itself: what waits and can still be stopped, what went out, and who answered. */
import { useState } from "react";
import type { OutMail } from "@/lib/sales/types";
import { ActionButton } from "./Actions";

export type MailLine = OutMail & { name: string; country: string; here: string; there: string };
const TAG: Record<OutMail["status"], [string, string]> = { waiting: ["planned", "medium"], sending: ["on its way", "medium"], sent: ["sent", "ok"], unsure: ["not sure it went out", "high"], failed: ["not sent", "high"], stopped: ["stopped", ""] };
export function MailRow({ m }: { m: MailLine }) {
  const [open, setOpen] = useState(false), [text, tone] = m.answer ? m.answer.kind === "reply" ? ["answered", "ok"] : m.answer.kind === "no" ? ["said no", "high"] : ["came back", "high"] : TAG[m.status];
  return <div className="card" id={m.id}>
    <div className="row" style={{ margin: 0, justifyContent: "space-between" }}><div><a href={`/leads/${m.leadId}`}><b>{m.name}</b></a> <span className={`tag ${tone}`}>{text}</span><div className="mute">Letter {m.step} of 3 to {m.to}. {m.status === "waiting" ? `Goes out ${m.here} your time (${m.there} in ${m.country}). Then they move to Contacted by themselves.` : m.status === "sent" ? `Sent ${m.here}.` : ""}</div></div>
      <div className="row" style={{ margin: 0 }}>{m.status === "waiting" && <><ActionButton url="/api/mail" body={{ act: "stop", id: m.id }} label="Stop it" kind="no" done={(j) => j.message} />{!m.now && <ActionButton url="/api/mail" body={{ act: "now", id: m.id }} label="Send it now" alt ask="Really now?" done={(j) => j.message} />}</>}<button type="button" className="btn alt" onClick={() => setOpen(!open)}>{open ? "Hide the letter" : "Show the letter"}</button></div></div>
    {m.error && m.status !== "sent" && <p className={m.status === "waiting" ? "mute" : "warn"} style={{ margin: "10px 0 0" }}>{m.error}.{m.status === "waiting" ? " KCMAS tries again." : m.status === "unsure" ? " KCMAS does not send it again by itself. Look in your mailbox under Sent, or ask them." : ""}</p>}
    {m.answer?.text && <blockquote dir="auto" style={{ whiteSpace: "pre-line", margin: "10px 0 0" }}>{m.answer.text}</blockquote>}{m.answer?.kind === "reply" && <p className="mute small" style={{ margin: "8px 0 0" }}>{m.answer.spam ? "It lies in your Spam folder: move it to the Inbox there. " : ""}Answer them from your mailbox. KCMAS writes nothing more to them by itself.</p>}
    {m.status === "sent" && m.nocopy && <p className="mute small" style={{ margin: "8px 0 0" }}>It went out, but the copy could not be put under Sent in your mailbox.</p>}
    {open && <div className="letter" style={{ marginTop: 12 }}><div className="lh"><span>To</span><b>{m.to}</b><span /></div><div className="lh"><span>Subject</span><b dir="auto">{m.subject}</b><span /></div><div className="lb" dir="auto">{m.body}</div></div>}
  </div>;
}
/** An approved letter that waited for the owner's own hand: KCMAS can take it over. */
export function SendIt({ id, check, renewed }: { id: string; renewed?: boolean; check: { no?: string; need: { agreed?: string; seen?: string } } }) {
  const [yes, setYes] = useState<{ agreed?: boolean; seen?: boolean; fresh?: boolean; read?: boolean }>({}); if (check.no) return <p className="mute small" style={{ flexBasis: "100%", margin: 0 }}>KCMAS cannot send this one itself: {check.no}.</p>;
  const lines = { fresh: "I have not sent this letter myself", ...(renewed ? { read: "I have read the new text (Show the message)" } : {}), ...check.need } as Partial<Record<"fresh" | "read" | "agreed" | "seen", string>>, keys = (["fresh", "read", "agreed", "seen"] as const).filter((k) => lines[k]);
  return <div style={{ flexBasis: "100%" }}>{keys.map((k) => <label className="confirm" key={k}><input type="checkbox" checked={!!yes[k]} onChange={(e) => setYes({ ...yes, [k]: e.target.checked })} /> <span>{lines[k]}.</span></label>)}{keys.every((k) => yes[k]) ? <ActionButton url="/api/mail" body={{ act: "send", id, ask: yes }} label="Let KCMAS send it" kind="go" done={(j) => j.message} /> : <button className="btn go" disabled title="Tick the lines above first">Let KCMAS send it</button>}</div>;
}
