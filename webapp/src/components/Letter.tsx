"use client";
/** A letter shown like the mail it becomes: To, Subject, then the text. Each part can be copied by itself, for a contact form. */
import { useState, type ReactNode } from "react";
import type { Letter } from "@/lib/sales/letter";
import { toast } from "./Shell";

export async function copy(text: string, what: string): Promise<boolean> { try { await navigator.clipboard.writeText(text); toast(`${what} copied`); return true; } catch { toast("The browser did not allow copying. Mark the text and copy it by hand.", "bad"); return false; } }
const Copy = ({ text, what }: { text: string; what: string }) => <button type="button" className="copy" onClick={() => void copy(text, what)}>Copy</button>;
export function LetterView({ l, edit }: { l: Letter; edit?: { subject: string; body: string; set: (x: { subject: string; body: string }) => void } }) {
  return (
    <div className="letter" role="group" aria-label="The message as it will be sent">
      <div className="lh"><span>To</span><b>{l.to}</b>{l.way === "gmail" ? <Copy text={l.to} what="Address" /> : l.href ? <a className="copy" href={l.href} target="_blank" rel="noreferrer noopener">Open</a> : <span />}</div>
      <div className="lh"><span>Subject</span>{edit ? <input value={edit.subject} aria-label="Subject" onChange={(e) => edit.set({ ...edit, subject: e.target.value })} /> : <b dir="auto">{l.subject}</b>}{edit ? <span /> : <Copy text={l.subject} what="Subject" />}</div>
      {edit ? <textarea value={edit.body} aria-label="Text" dir="auto" onChange={(e) => edit.set({ ...edit, body: e.target.value })} /> : <div className="lb" dir="auto">{l.body}{l.send && !l.send.no && l.place ? `\n${l.place}` : ""}</div>}
    </div>
  );
}
/** What happens after the yes, in one sentence. */
export const afterYes = (l: Letter): string => (l.send && !l.send.no ? `KCMAS sends it itself from ${l.send.from}: ${l.send.here} your time (${l.send.there} there), in their office hours. Until then you can stop it on the Lead finder page.` : l.send?.no && l.way === "gmail" ? `KCMAS cannot send this one itself: ${l.send.no}.` : l.ask ? "After your yes the message waits under Lead finder, Approved, for you to send. Press I sent it there when it is out." : l.way === "gmail" ? "Your Gmail opens with the address, the subject and the text filled in, and you press Send. Then press I sent it on the Lead finder page. KCMAS can send letters itself once it has its own mailbox: npm run mail:setup in the webapp folder." : l.way === "form" ? "KCMAS does not send it. Their website opens and the text is copied, so you can paste it in their form. Then press I sent it on the Lead finder page." : l.way === "linkedin" ? "KCMAS does not send it. Their LinkedIn page opens and the text is copied. Then press I sent it on the Lead finder page." : "There is no address yet: KCMAS keeps the message until you have one.");

/** An approved letter that still has to go out. */
export function SendLetter({ l, children }: { l: Letter; children?: ReactNode /* the button that says it is out */ }) {
  const [open, setOpen] = useState(false);
  return <div style={{ flexBasis: "100%" }}><div className="row" style={{ margin: 0 }}>{l.href && <a className="btn" href={l.href} target="_blank" rel="noreferrer noopener" onClick={() => { if (l.way !== "gmail") void copy(l.body, "Text"); }}>{l.way === "gmail" ? "Open in Gmail" : l.way === "form" ? "Copy the text and open their website" : "Copy the text and open LinkedIn"}</a>}{children}<button className="btn alt" onClick={() => setOpen(!open)}>{open ? "Hide the message" : "Show the message"}</button></div>{open && <LetterView l={l} />}</div>;
}
