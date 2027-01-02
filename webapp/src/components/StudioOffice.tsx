"use client";
/** The content team's own office on the Content page: nine experts, what each does now, and what the studio remembers. It asks the server while it is in view. */
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import type { StudioState } from "@/lib/content/studio";
import type { ChatLine } from "@/lib/command/state";
import Link from "next/link";

const Stage = dynamic(() => import("./Stage"), { ssr: false, loading: () => <div className="stage studio wait" /> });
const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

/** The same conversation as on the first page: what is said here is answered by the Orchestrator and passed to the team. */
function Tell() {
  const [text, setText] = useState(""), [busy, setBusy] = useState(""), [a, setA] = useState<{ q: string; m?: ChatLine; bad?: string } | null>(null), r = useRouter();
  const go = async () => { const q = text.trim(); if (!q || busy) return; setBusy(q); setText(""); setA(null); try { const x = await fetch("/api/command/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: q }) }), j = await x.json().catch(() => ({})); setA(x.ok ? { q, m: j.answer } : { q, bad: j.error ?? "That did not work. Try again." }); if (!x.ok) setText(q); r.refresh(); } catch { setA({ q, bad: "No connection to KCMAS. Try again." }); setText(q); } finally { setBusy(""); } };
  return <div className="desk-talk" style={{ margin: "12px 0 0" }}>
    {(busy || a) && <div className="log" role="log"><div className="say owner"><p>{busy || a!.q}</p></div>{busy ? <div className="say team thinking" aria-label="Thinking"><i /><i /><i /></div> : a!.bad ? <div className="say team"><p className="bad">{a!.bad}</p></div> : <div className="say team"><p>{a!.m!.text}</p>{a!.m!.did?.map((d) => <p key={d} className={`did${/^Not /.test(d) ? " no" : ""}`}>{d}</p>)}{!!a!.m!.links?.length && <div className="chips">{a!.m!.links.map((l) => <Link key={l.href} className="chip" href={l.href}>{l.label}</Link>)}</div>}</div>}</div>}
    <form onSubmit={(e) => { e.preventDefault(); void go(); }}><textarea rows={1} maxLength={1500} value={text} placeholder="Tell the team what to do, for example: upload the posts now" aria-label="Message to the content team" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void go(); } }} /><button className="btn go" disabled={!!busy || !text.trim()}>Send</button></form>
  </div>;
}
export function StudioOffice({ start }: { start: StudioState }) {
  const [s, setS] = useState(start), [live, setLive] = useState(true), r = useRouter(); useEffect(() => setS(start), [start]);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>, off = false, misses = 0, was = start.busy;
    const pull = async () => { if (off) return; if (!document.hidden) try { const x = await fetch("/api/content/studio", { cache: "no-store" }); if (!x.ok) throw new Error(); const n = (await x.json()) as StudioState; if (!off) { setS(n); setLive(true); misses = 0; if (was && !n.busy) r.refresh(); was = n.busy; } } catch { if (++misses > 1 && !off) setLive(false); } if (!off) t = setTimeout(pull, misses ? Math.min(30000, 5000 * 2 ** misses) : 5000); };
    t = setTimeout(pull, 5000); return () => { off = true; clearTimeout(t); };
  }, [r, start.busy]);
  const m = s.memory, again = m.rest ? `${m.rest} days` : "never";
  return <section aria-label="The content team" style={{ marginBottom: 22 }}>
    <div className="row" style={{ margin: "0 0 10px" }}><b style={{ fontSize: 19 }}>The content team</b><span className={`live${live ? "" : " gone"}`} role="status"><i aria-hidden />{live ? "Live" : "No connection"}</span><span className="mute" style={{ flex: "1 1 240px" }}>{s.line}</span></div>
    <Stage agents={s.agents} board={s.board} room="studio" />
    <Tell />
    <details className="card more" id="memory" style={{ marginTop: 12, scrollMarginTop: 80 }}><summary>What the team remembers</summary>
      <ul className="tight" style={{ marginTop: 10 }}>
        <li>{m.rest ? `A picture that opened a post rests ${again} before it may open another one on the same social media. Pictures that never opened a post come first.` : "A picture opens only one post on each social media, ever."}</li>
        <li>Seconds of a clip that people saw in the last {m.shotDays} days are not cut in again while there are others.</li><li>A headline of a product does not come back within three weeks while another one fits.</li>
        {m.left && <li>{m.left.left} photos and clips have never opened a post on {m.left.net}. At your pace the pictures last {m.left.days === 1 ? "one day" : `${m.left.days} days`} before one would have to come back.</li>}
        {(m.seen > 0 || m.unseen > 0) && <li>The picture expert knows {m.seen} of {m.seen + m.unseen} files.{m.differs > 0 ? ` In ${m.differs} of them the picture shows something else than your label; the picture counts.` : ""}</li>}</ul>
      {m.posts.length > 0 && <><p style={{ margin: "14px 0 6px", fontWeight: 600 }}>The last two weeks</p><ul className="tight">{m.posts.slice(0, 14).map((p) => <li key={p.id}>{day(p.date)}{p.slot > 1 ? `, post ${p.slot}` : ""}: <b>{p.headline}</b> <span className="mute">{p.line}{p.covers.length > 0 && `. First pictures: ${[...new Set(p.covers.map((c) => c.shows.replace(/\.$/, "")))].slice(0, 3).join("; ")}`}{p.liked !== undefined && `. ${p.liked} reactions per 100 people`}</span></li>)}</ul></>}
    </details>
  </section>;
}
