"use client";
/** The first page: what the machine and the plan have left, a talk with the Orchestrator, the office, and today's targets with what is missing.
 *  It asks the server every few seconds while the page is in view and stops when it is not. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "./Icon";
import { toast } from "./Shell";
import type { ChatLine, CommandState, Meter, TeamRow } from "@/lib/command/state";
import { AGENTS, actionLabel, actionTiers } from "@/lib/office/layout";

/** What an agent does alone and what it asks first, from the rules (tiers.ts). */
const MAY = Object.fromEntries(AGENTS.map((a) => { const t = actionTiers(a), say = (w: string) => t.filter((x) => x.tier === w).map((x) => actionLabel(x.action).toLowerCase()), ask = say("approval"); return [a.id, ask.length ? [`Asks you first: ${ask.join(", ")}`] : ["Works alone; it commits you to nothing"]]; }));
const Stage = dynamic(() => import("./Stage"), { ssr: false, loading: () => <div className="stage wait" /> });
const EVERY = 4000, IDEAS = ["What should I do first?", "What is missing for today's posts?", "Upload today's posts", "Which buyers wait for an answer?", "Look for new buyers"];
const hm = (t: string) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

function Strip({ list }: { list: Meter[] }) {
  return <div className="strip">{list.map((m) => <div key={m.id} className={`meter ${m.tone}`}><span>{m.href ? <Link href={m.href} title="See where it goes">{m.label}</Link> : m.label}</span><b>{m.value}</b>
    <div className={`track${m.share === null ? " unknown" : ""}`} role="img" aria-label={m.share === null ? "not known" : `${Math.round(m.share * 100)} percent`}>{m.share !== null && <i style={{ width: `${Math.max(m.id === "render" && !m.share ? 100 : 0, Math.round(m.share * 100))}%` }} />}</div><small>{m.note}</small></div>)}</div>;
}
function Tally({ r }: { r: TeamRow }) {
  if (!r.total) return <span className="mute">{r.none}</span>;
  return <span className="tally"><b>{r.done}/{r.total}</b>{r.total <= 12 ? <span aria-hidden>{Array.from({ length: r.total }, (_, i) => <i key={i} className={i < r.done ? "full" : i < r.done + r.part ? "half" : ""} />)}</span> : <span className="track" aria-hidden><i style={{ width: `${(r.done / r.total) * 100}%` }} /></span>}<small>{r.unit}</small></span>;
}
function Bubble({ m }: { m: ChatLine }) {
  return <div className={`say ${m.who}`}><p>{m.text}</p>{m.did?.map((d) => <p key={d} className={`did${/^(Not|Could not) /.test(d) ? " no" : ""}`}><Icon name={/^(Not|Could not) /.test(d) ? "close" : "check"} size={16} />{d}</p>)}{!!m.links?.length && <div className="chips">{m.links.map((l) => <Link key={l.href} className="chip" href={l.href}>{l.label}</Link>)}</div>}<time dateTime={m.t} suppressHydrationWarning>{hm(m.t)}{m.by === "rules" ? ", by fixed rules" : ""}</time></div>;
}

export function Command({ start, ask }: { start: CommandState; ask?: string }) {
  const [s, setS] = useState(start), [live, setLive] = useState(true), [text, setText] = useState(ask ?? ""), [busy, setBusy] = useState<string | null>(null), [flip, setFlip] = useState(false), log = useRef<HTMLDivElement>(null), box = useRef<HTMLTextAreaElement>(null), router = useRouter(), decide = useRef(start.board.decide);
  const take = useCallback((n: CommandState) => { setS(n); if (n.board.decide !== decide.current) { decide.current = n.board.decide; router.refresh(); } }, [router]);          // a new decision: the cards below come from the server
  useEffect(() => { setS(start); decide.current = start.board.decide; }, [start]);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>, off = false, misses = 0;
    const pull = async () => { if (off) return; if (!document.hidden) try { const r = await fetch("/api/command", { cache: "no-store" }); if (!r.ok) throw new Error(String(r.status)); const n = await r.json(); if (!off) { take(n); misses = 0; setLive(true); } } catch { if (++misses > 1 && !off) setLive(false); } if (!off) t = setTimeout(pull, misses ? Math.min(30000, EVERY * 2 ** misses) : EVERY); };
    const back = () => { if (!document.hidden) { clearTimeout(t); void pull(); } }; t = setTimeout(pull, EVERY); document.addEventListener("visibilitychange", back); return () => { off = true; clearTimeout(t); document.removeEventListener("visibilitychange", back); };
  }, [take]);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [s.chat.length, busy]);
  useEffect(() => { if (ask) box.current?.focus(); }, [ask]);
  const post = async (url: string, body: unknown) => { const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error ?? "That did not work. Try again."); return j; };
  const send = async (t: string) => { const q = t.trim(); if (!q || busy) return; setBusy(q); setText(""); try { take((await post("/api/command/chat", { text: q })).state); } catch (e) { setText(q); toast((e as Error).message, "bad"); } finally { setBusy(null); box.current?.focus(); } };
  const act = async (action: string) => { setFlip(true); try { take(await post("/api/command", { action })); } catch (e) { toast((e as Error).message, "bad"); } finally { setFlip(false); } };
  const crew = useMemo(() => s.agents.map((a) => ({ ...a, more: MAY[a.id], ...(busy && a.id === "orchestrator" ? { mood: "working" as const, note: "Answering you" } : {}) })), [s.agents, busy]);   // known here before the server says it
  const wall = useMemo(() => { const b = s.board; return [{ n: String(b.decide), label: b.decide === 1 ? "decision for you" : "decisions for you", hot: b.decide > 0 }, { n: `${b.posts[0]}/${b.posts[1]}`, label: "posts today", bar: b.posts[1] ? b.posts[0] / b.posts[1] : 0 }, { n: `${b.quotes[0]}/${b.quotes[1]}`, label: "inquiries answered", bar: b.quotes[1] ? b.quotes[0] / b.quotes[1] : 0 }]; }, [s.board]);
  return (
    <div className="command">
      <header className="cmd-head"><h2>KrakaCoal team</h2><span className={`live${s.paused ? " held" : live ? "" : " gone"}`} role="status"><i aria-hidden />{s.paused ? "Paused" : live ? "Live" : "No connection"}</span>
        <nav><Link className={`btn alt${s.board.decide ? " hot" : ""}`} href="/#decide">Decisions<em>{s.board.decide}</em></Link><Link className={`btn alt${s.approvePosts ? " hot" : ""}`} href="/content">Posts to approve<em>{s.approvePosts}</em></Link></nav></header>
      <Strip list={s.meters} />
      <section className="desk-talk" id="ask" aria-label="Orchestrator">
        <div className="talk-head"><h3>Orchestrator</h3><p>{s.line}</p>{s.chat.length > 0 && <button type="button" className="quiet" disabled={flip} onClick={() => act("clear")}>Clear</button>}<button type="button" className="btn sm alt" disabled={flip} onClick={() => act(s.paused ? "go_on" : "pause")}>{s.paused ? "Go on" : "Pause"}</button></div>
        <div className="log" ref={log} role="log" aria-live="polite">
          {!s.chat.length && !busy && <div className="hello"><p>Ask what is going on, or say what the team should do. Your word is enough for the posts. Quotes, orders, letters and money you approve yourself.</p><div className="chips">{IDEAS.map((i) => <button key={i} type="button" className="chip" onClick={() => send(i)}>{i}</button>)}</div></div>}
          {s.chat.map((m) => <Bubble key={m.id} m={m} />)}
          {busy && <>{s.chat.at(-1)?.text !== busy && <div className="say owner"><p>{busy}</p></div>}<div className="say team thinking" aria-label="Thinking"><i /><i /><i /></div></>}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); void send(text); }}><textarea ref={box} rows={1} maxLength={1500} value={text} placeholder="Tell the orchestrator what to do, or ask what is going on" aria-label="Message to the orchestrator" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(text); } }} /><button className="btn go" disabled={!!busy || !text.trim()}>Send</button></form>
      </section>
      <div id="office" style={{ scrollMarginTop: 72 }}><Stage agents={crew} board={wall} /></div>
      {s.ticker.length > 0 && <ul className="ticker">{s.ticker.map((x, i) => <li key={i} title={x.text}><b>{x.who}</b> {x.text}</li>)}</ul>}
      <div className="sec"><h3>Today</h3><span className="mute">{s.day}</span></div>
      <div className="day" role="table" aria-label="Today per team">
        <div role="row" className="cap"><span role="columnheader">Team</span><span role="columnheader">Done</span><span role="columnheader">In work</span><span role="columnheader">What is missing</span></div>
        {s.teams.map((r) => <div role="row" key={r.id}>
          <div role="cell"><Link href={r.href}>{r.name}</Link><small>{r.sub}</small></div><div role="cell"><Tally r={r} /></div>
          <div role="cell" className={r.work ? "" : "idle-cell"}>{r.work ? <><Link href={r.work.href}>{r.work.text}</Link><small>{r.work.sub}</small></> : <span className="mute">Nothing now</span>}</div>
          <div role="cell">{r.missing.length ? <ul>{r.missing.map((m) => <li key={m.text} className={m.hot ? "hot" : ""}><Link href={m.href}>{m.text}</Link></li>)}</ul> : <span className="fine"><Icon name="check" size={17} />Nothing</span>}</div></div>)}
      </div>
    </div>
  );
}
