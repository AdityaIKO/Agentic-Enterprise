"use client";
/** Content schedule: when the idea and the edit happen, which platforms and when to post, caption languages per line, your buying windows, Telegram. */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { send } from "./Actions";
import { toast } from "./Shell";
import { PLATFORMS, LANGS, POSTED, type PlatformId } from "@/lib/agents/content";
import { canAuto, NET, NET_NAME, type Connected } from "@/lib/content/channels";
import { Autopilot } from "./ContentDayView";
import { LINES } from "@/lib/content/lines";
import type { ContentSettings } from "@/lib/content/types";
import { tasteText } from "@/lib/content/learn";

export function ContentSchedule({ settings, connected, tokenSet, paired, pairCode }: { settings: ContentSettings; connected: Connected; tokenSet: boolean; paired: boolean; pairCode?: string }) {
  const r = useRouter(), [c, setC] = useState(settings), [was, setWas] = useState(() => JSON.stringify(settings)), [code, setCode] = useState(pairCode);
  const dirty = JSON.stringify(c) !== was, langs = c.postLangs?.length ? c.postLangs : POSTED, short = (id: string) => LANGS.find((l) => l.id === id)!.name.replace(/.*\((.*)\)/, "$1");
  const save = async (body: Record<string, unknown>) => { const j = await send("/api/content/settings", body, "PATCH"); if (!j) return; toast("Schedule saved"); setWas(JSON.stringify(c)); if (j.settings?.telegram) setCode(j.settings.telegram.pairCode); r.refresh(); };
  const togAuto = (p: PlatformId) => setC({ ...c, autoPost: c.autoPost?.includes(p) ? c.autoPost.filter((x) => x !== p) : [...(c.autoPost ?? []), p] });
  const togPlat = (p: PlatformId) => setC({ ...c, platforms: c.platforms.includes(p) ? c.platforms.filter((x) => x !== p) : [...c.platforms, p], ...(c.autopilot && canAuto(p) && !c.platforms.includes(p) ? { autoPost: [...new Set([...(c.autoPost ?? []), p])] } : {}) });
  const [busy, setBusy] = useState(false), pilot = async (on: boolean) => { setBusy(true); const j = await send("/api/content/settings", { standingOk: on }, "PATCH"); setBusy(false); if (!j) return; const n = { autopilot: j.settings.autopilot, autoPost: j.settings.autoPost }; setC({ ...c, ...n }); setWas(JSON.stringify({ ...JSON.parse(was), ...n })); toast(on ? "Autopilot is on" : "Autopilot is off: every post waits for your OK"); r.refresh(); };
  const season = (i: number, p: Partial<ContentSettings["seasons"][number]>) => setC({ ...c, seasons: c.seasons.map((x, j) => (j === i ? { ...x, ...p } : x)) }), shown = [...PLATFORMS].sort((x, y) => Number(settings.platforms.includes(y.id)) - Number(settings.platforms.includes(x.id)));
  return (
    <div>
      <Autopilot on={!!c.autopilot} connected={connected} busy={busy} set={(on) => void pilot(on)} />
      <div className="card">
        <label className="switch"><span>Make content every day<small>Each post is cut for every platform below{c.autopilot ? " and goes out by itself where KCMAS can upload" : " and waits for your OK"}.</small></span><input type="checkbox" role="switch" checked={c.on} onChange={(e) => setC({ ...c, on: e.target.checked })} /></label>
        <div className="form-grid" style={{ marginTop: 14 }}>
          <label><span>Posts a day, on every platform</span><select value={c.perDay} onChange={(e) => setC({ ...c, perDay: +e.target.value })}><option value={2}>Two different ones</option><option value={1}>One</option></select></label><label><span>The idea comes at</span><input type="time" value={c.briefTime} onChange={(e) => setC({ ...c, briefTime: e.target.value })} /></label><label><span>Editing starts at</span><input type="time" value={c.editTime} onChange={(e) => setC({ ...c, editTime: e.target.value })} /></label>
          <label><span>Video length, seconds</span><input type="number" min={8} max={60} value={c.seconds} onChange={(e) => setC({ ...c, seconds: +e.target.value })} /></label><label><span>Words on the pictures in</span><select value={c.screenLang} onChange={(e) => setC({ ...c, screenLang: e.target.value as never })}>{LANGS.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
          <label><span>Look of pictures and videos</span><select value={c.style?.params.look ?? "soft"} onChange={(e) => setC({ ...c, style: { params: { ...(c.style?.params ?? {}), look: e.target.value as "soft" | "box" }, notes: c.style?.notes ?? [] } })}><option value="soft">Full picture, soft shade under the words</option><option value="box">Plain box beside the picture</option></select></label>
          <label><span>The same first picture again, on one social media</span><select value={c.coverDays ?? 7} onChange={(e) => setC({ ...c, coverDays: +e.target.value })}><option value={7}>After 7 days at the earliest</option><option value={14}>After 14 days at the earliest</option><option value={30}>After 30 days at the earliest</option><option value={0}>Never</option></select></label></div>
        <p className="mute" style={{ margin: "12px 0 0" }}>Pictures that never opened a post always come first. When no picture is free, the post waits for you instead of repeating one.</p>
        <p className="mute" style={{ margin: "12px 0 0" }}>A new look starts with the next idea. Times are Jakarta time unless you changed the server&apos;s clock.</p>
      </div>
      <h3>Where and when</h3>
      <div className="card">{shown.map((p) => { const on = c.platforms.includes(p.id); return (
        <div key={p.id} className="switch" style={{ cursor: "default", flexWrap: "wrap" }}><span style={{ flex: "1 1 220px" }}>{p.name}<small>{p.w} × {p.h}. {p.note}</small></span>
          {on && NET[p.id] && <label className="small" title={connected[NET[p.id]!] ? "KCMAS uploads it at this time" : `${NET_NAME[NET[p.id]!]} is not connected yet; until then the finished file comes to you`}><input type="checkbox" className="tick" checked={!!c.autoPost?.includes(p.id)} onChange={() => togAuto(p.id)} /> posts by itself{connected[NET[p.id]!] ? "" : ", once connected"}</label>}
          {on && <input type="time" className="time" aria-label={`Time for ${p.name}`} value={c.postTimes[p.id] ?? "16:00"} onChange={(e) => setC({ ...c, postTimes: { ...c.postTimes, [p.id]: e.target.value } })} />}
          {on && c.perDay > 1 && <input type="time" className="time" aria-label={`Second time for ${p.name}`} value={c.secondTimes[p.id] ?? "20:00"} onChange={(e) => setC({ ...c, secondTimes: { ...c.secondTimes, [p.id]: e.target.value } })} />}
          <input type="checkbox" role="switch" aria-label={p.name} checked={on} onChange={() => togPlat(p.id)} /></div>); })}
        <p className="mute" style={{ margin: "12px 0 0" }}>The first times suit midday in the Gulf and morning in Europe, the second ones the evening there. Change them when you see your own results. Two posts in one place go out at least an hour and a half apart. This computer must be on and awake at these times; what it sleeps through on the same day goes out when it wakes, older posts do not.</p></div>
      <h3>Caption languages</h3>
      <div className="card"><p style={{ marginTop: 0 }}><b>In every caption, in this order:</b> {langs.map(short).join(", ")}</p><div className="chips">{LANGS.map((g) => <button type="button" key={g.id} className="chip" style={{ minHeight: 32 }} aria-pressed={langs.includes(g.id)} onClick={() => { const n = langs.includes(g.id) ? langs.filter((x) => x !== g.id) : [...langs, g.id]; if (n.length && n.length < 7) setC({ ...c, postLangs: n }); }}>{short(g.id)}</button>)}</div>
        <p className="mute" style={{ margin: "10px 0 16px" }}>They stand under each other in one text, each with its own hashtags. Where a place takes less text (Instagram: 2,200 characters and 5 hashtags), KCMAS shortens it by itself. A change starts with the next idea.</p>
        <p><b>More languages, only to copy:</b></p>{LINES.map((l) => <div key={l.id} className="row" style={{ margin: "8px 0" }}><b style={{ flex: "0 0 210px" }}>{l.name}</b><div className="chips">{LANGS.filter((g) => !langs.includes(g.id)).map((g) => <button type="button" key={g.id} className="chip" style={{ minHeight: 32 }} aria-pressed={!!c.lineLangs[l.id]?.includes(g.id)} onClick={() => setC({ ...c, lineLangs: { ...c.lineLangs, [l.id]: c.lineLangs[l.id]?.includes(g.id) ? c.lineLangs[l.id].filter((x) => x !== g.id) : [...(c.lineLangs[l.id] ?? []), g.id] } })}>{g.name.replace(/ \(.*/, "")}</button>)}</div></div>)}
        <p className="mute" style={{ margin: "10px 0 0" }}>Captions in other languages than English are checked before you see them. Without a model only the rules check them, so let a native speaker have a look.</p></div>
      <h3>When buyers order</h3>
      <div className="card"><p className="mute">A product gets more days inside its season. The dates are yours to set.</p>{c.seasons.map((x, i) => <div key={i} style={{ borderTop: "1px solid var(--line)", padding: "14px 0" }}><div className="row" style={{ marginTop: 0 }}><input style={{ flex: "1 1 220px" }} aria-label="Name" value={x.name} onChange={(e) => season(i, { name: e.target.value })} /><input type="date" aria-label="From" value={x.from} onChange={(e) => season(i, { from: e.target.value })} /><span className="mute">to</span><input type="date" aria-label="To" value={x.to} onChange={(e) => season(i, { to: e.target.value })} /><button className="btn sm alt" onClick={() => setC({ ...c, seasons: c.seasons.filter((_, j) => j !== i) })}>Remove</button></div>
          <div className="chips">{LINES.map((l) => <button type="button" key={l.id} className="chip" style={{ minHeight: 32 }} aria-pressed={x.lines.includes(l.id)} onClick={() => season(i, { lines: x.lines.includes(l.id) ? x.lines.filter((y) => y !== l.id) : [...x.lines, l.id] })}>{l.name}</button>)}</div></div>)}
        <button className="btn sm alt" onClick={() => setC({ ...c, seasons: [...c.seasons, { name: "New season", lines: [], from: new Date().toISOString().slice(0, 10), to: new Date().toISOString().slice(0, 10) }] })}>Add a season</button></div>
      <h3>Your taste</h3>
      <div className="card">{tasteText(c.style).length ? <><p>Every new day starts from what you asked for before:</p><ul className="tight">{tasteText(c.style).map((t) => <li key={t}>{t}</li>)}</ul>{c.style?.notes[0] && <p className="mute">Last request: &ldquo;{c.style.notes[0].text}&rdquo;</p>}<button className="btn sm alt" onClick={async () => { await save({ resetStyle: true }); setC({ ...c, style: undefined }); }}>Forget these</button></> : <p className="mute" style={{ margin: 0 }}>Nothing yet. When you ask for a change, for example &ldquo;brighter&rdquo;, the next days start from it.</p>}</div>
      <div className="row" style={{ position: "sticky", bottom: 16, zIndex: 6, justifyContent: "flex-end", pointerEvents: "none" }}>{dirty && <button className="btn go" style={{ pointerEvents: "auto", boxShadow: "0 8px 30px rgba(0,0,0,.25)" }} onClick={() => save({ ...c, telegram: undefined })}>Save the schedule</button>}</div>
      <details className="more"><summary>Telegram (optional{paired ? ", paired" : ", not used"})</summary>
      <div className="card">
        <p className="mute" style={{ marginTop: 0 }}>You do not need it: everything is on this page, also on your phone. It is there for the day KCMAS runs on a server, or when you want messages.</p>
        {!tokenSet ? <ol style={{ margin: "6px 0" }}>
          <li>In Telegram, open @BotFather, send /newbot and follow the steps. It gives you a token.</li>
          <li>Put it in <code>webapp/.env</code> as <code>TELEGRAM_CONTENT_BOT_TOKEN=...</code> (never in git), then restart the app.</li>
          <li>Come back here and press &quot;Make a pairing code&quot;.</li></ol>
          : paired ? <p>Paired. The daily idea, the final preview and the files come to your Telegram chat. <button className="btn alt" onClick={() => save({ unpair: true })}>Unpair</button></p>
          : <p>Token found. <button className="btn alt" onClick={() => save({ pair: true })}>Make a pairing code</button>{code && <> Send <code>/pair {code}</code> to your bot. The code works once.</>}</p>}
        <p className="mute">The app asks Telegram for new messages, so it needs no public address. Only your paired chat is answered. Bots can download files up to 20 MB from Telegram; upload larger clips here.</p>
      </div>
      </details>
    </div>
  );
}
