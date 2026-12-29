"use client";
/** The WhatsApp page's moving parts: loading again when something came in, the reply box, sorting out who is a buyer, and putting a chat in by hand. */
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { chatInZip, readChat, type ChatFile } from "@/lib/leads/wa-export";
import { dayOf } from "@/lib/format";
import { ActionButton, send } from "./Actions";
import { copy } from "./Letter";
import { toast } from "./Shell";

/** Looks every eight seconds whether something changed, only while the page is in view. */
export function Fresh() {
  const r = useRouter(), was = useRef("");
  useEffect(() => { const t = setInterval(async () => { if (document.hidden) return; try { const j = await (await fetch("/api/chats")).json(); if (was.current && was.current !== j.stamp) r.refresh(); was.current = j.stamp; } catch { /* the next look */ } }, 8000); return () => clearInterval(t); }, [r]);
  return null;
}
/** The newest message is at the bottom, so the talk opens there. */
export function Bottom({ n }: { n: string }) { const at = useRef<HTMLSpanElement>(null); useEffect(() => { const b = at.current?.parentElement; if (b) b.scrollTop = b.scrollHeight; }, [n]); return <span ref={at} />; }

interface Sug { ok: boolean; draft?: string; meaning?: string; english?: string; note?: string; decide?: string[]; warnings?: string[] }
/** Write it, let KCMAS write it in their language, then send it from here or copy it into WhatsApp. */
export function Reply({ id, can, left }: { id: string; can: boolean; left: number }) {
  const [t, setT] = useState(""), [busy, setBusy] = useState(""), [sug, setSug] = useState<Sug | null>(null), r = useRouter(), direct = can && left > 0;
  const suggest = async () => { setBusy("think"); const j = (await send(`/api/customers/${id}`, { action: "suggest", text: t })) as Sug | null; setBusy(""); if (!j) return; setSug(j); if (j.ok && j.draft) setT(j.draft); };
  const done = () => { setT(""); setSug(null); r.refresh(); };
  return (
    <div className="reply">
      {sug && !sug.ok && <p className="mute">{sug.english ? `In English: ${sug.english}. ` : ""}{sug.note}</p>}
      {sug?.ok && <p className="mute small">{sug.meaning && <><b>It says:</b> {sug.meaning} </>}{!!sug.decide?.length && <><b>You decide:</b> {sug.decide.join("; ")}. </>}{!!sug.warnings?.length && <span className="warn">Check: {sug.warnings.join("; ")}.</span>}</p>}
      <textarea value={t} dir="auto" onChange={(e) => setT(e.target.value)} placeholder="Write in any language, or press Suggest a reply" aria-label="Your reply" style={{ minHeight: 84 }} />
      <div className="row" style={{ marginBottom: 0 }}>
        {direct ? <button className="btn go" disabled={!!busy || t.trim().length < 2} onClick={async () => { setBusy("send"); const j = await send("/api/chats", { act: "send", id, text: t }); setBusy(""); if (j) { toast("Sent on WhatsApp"); done(); } }}>{busy === "send" ? "Sending…" : "Send on WhatsApp"}</button>
          : <button className="btn go" disabled={!!busy || t.trim().length < 2} onClick={async () => { if (!(await copy(t, "Reply"))) return; setBusy("log"); const j = await send(`/api/customers/${id}`, { action: "sent", text: t }); setBusy(""); if (j) { toast("Copied. Paste it in WhatsApp; it is on file here."); done(); } }}>Copy for WhatsApp</button>}
        <button className="btn alt" disabled={!!busy} onClick={suggest}>{busy === "think" ? "Thinking…" : t.trim() ? "Put it in their language" : "Suggest a reply"}</button>
        <span className="mute small">{direct ? `You can send from here for ${left >= 1 ? `${Math.floor(left)} more ${Math.floor(left) === 1 ? "hour" : "hours"}` : "less than an hour"}.` : can ? "Their last message is over 24 hours old, so WhatsApp wants this one from your phone." : ""}</span>
      </div>
    </div>
  );
}

export function Sort({ hash }: { hash: string }) {
  const r = useRouter();
  return <span className="row" style={{ margin: 0 }}><ActionButton url="/api/chats" body={{ act: "yes", hash }} label="A buyer" kind="sm" done="On file as a buyer" onDone={(j) => r.push(`/chats?b=${encodeURIComponent(j.id)}`)} /><ActionButton url="/api/chats" body={{ act: "no", hash }} label="Not a buyer" kind="sm" alt done="Left out from now on" /></span>;
}

/** A chat put in by hand: copied from WhatsApp Web, or the file from "Export chat". It is read here in the browser; only the messages go to KCMAS. */
export function AddChat({ open = false }: { open?: boolean }) {
  const [f, setF] = useState<ChatFile | null>(null), [us, setUs] = useState(""), [phone, setPhone] = useState(""), [text, setText] = useState(""), [over, setOver] = useState(false), [busy, setBusy] = useState(false), r = useRouter();
  const take = (t: string, name = "") => { const x = readChat(t, name); if (!x.lines.length) { setF(null); if (t.trim().length > 20) toast("KCMAS does not see WhatsApp messages in it. Copy whole messages, with the time and the name.", "bad"); return; } setF(x); setUs(x.us ?? ""); setPhone(x.phone ?? ""); };
  const file = async (x?: File) => { if (!x) return; try { const t = /\.zip$/i.test(x.name) ? await chatInZip(await x.arrayBuffer()) : await x.text(); if (t === null) return toast("There is no chat in this file.", "bad"); take(t, x.name); } catch { toast("This file cannot be read. In WhatsApp choose Export chat, Without media.", "bad"); } };
  const them = f?.names.filter((x) => x.name !== us) ?? [], n = f?.lines.filter((l) => l.name !== us).length ?? 0;
  return (
    <details className="more card" open={open || undefined} id="add"><summary>Put in a chat by hand</summary>
      <div className="grid2"><div><p><b>From WhatsApp Web or the Mac app</b></p><p className="mute">Mark the messages with the mouse, copy, and paste them in the box.</p></div><div><p><b>The whole chat, from the phone</b></p><p className="mute">Open the chat, tap the name, then Export chat, Without media. Save the file and drop it here.</p></div></div>
      {!f && <div className={`drop${over ? " over" : ""}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void file(e.dataTransfer.files[0]); }}>
        <textarea value={text} onChange={(e) => { setText(e.target.value); if (e.target.value.length - text.length > 30) take(e.target.value); }} placeholder="Paste the messages here, or drop the file" aria-label="Messages" dir="auto" />
        <div className="row"><label className="btn alt" style={{ cursor: "pointer" }}>Choose a file<input type="file" accept=".txt,.zip,text/plain,application/zip" style={{ display: "none" }} onChange={(e) => { void file(e.target.files?.[0]); e.target.value = ""; }} /></label>{text.trim().length > 20 && <button className="btn" onClick={() => take(text)}>Read it</button>}</div></div>}
      {f && <form onSubmit={async (e) => { e.preventDefault(); setBusy(true); const j = await send("/api/chats", { act: "add", phone, name: them[0]?.name, msgs: f.lines.map((l) => ({ t: l.t, from: l.name === us ? "owner" : "buyer", text: l.text })) }); setBusy(false); if (j) { toast(j.added ? `${j.added} messages on file` : "These messages were on file already"); setF(null); setText(""); r.push(`/chats?b=${encodeURIComponent(j.id)}`); r.refresh(); } }}>
        <p><b>{f.lines.length} messages</b>, {dayOf(f.lines[0].t)} to {dayOf(f.lines.at(-1)!.t)}{them.length === 1 && us ? `, with ${them[0].name}` : ""}.</p>
        <div className="form-grid"><label><span>Which one is you?</span><select value={us} required onChange={(e) => setUs(e.target.value)}><option value="" disabled>Choose</option>{f.names.map((x) => <option key={x.name} value={x.name}>{x.name} ({x.n})</option>)}</select></label>
          <label><span>Their WhatsApp number</span><input value={phone} required onChange={(e) => setPhone(e.target.value)} placeholder="+966 50 123 4567" inputMode="tel" autoComplete="off" /></label></div>
        {us && them.length > 1 && <p className="warn">More than one other person writes here. KCMAS keeps one buyer per chat, so a group does not fit.</p>}
        <div className="row"><button className="btn go" disabled={busy || !us || !n || them.length > 1}>{busy ? "Reading it, up to a minute…" : "Put it on file"}</button><button type="button" className="btn alt" onClick={() => setF(null)}>Cancel</button></div>
      </form>}
    </details>
  );
}
