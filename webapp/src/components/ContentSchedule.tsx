"use client";
/** Content schedule: when the idea and the edit happen, which platforms and when to post, caption languages per line, your buying windows, Telegram. */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { PLATFORMS, LANGS, type PlatformId } from "@/lib/agents/content";
const META: PlatformId[] = ["ig-feed", "ig-reel", "ig-story", "ig-story-video", "fb-feed", "fb-story", "fb-story-video"];   // same list as lib/content/publish.ts (kept here: that file is server code)
import { LINES } from "@/lib/content/lines";
import type { ContentSettings } from "@/lib/content/types";
import { tasteText } from "@/lib/content/learn";

export function ContentSchedule({ settings, tokenSet, paired, pairCode }: { settings: ContentSettings; tokenSet: boolean; paired: boolean; pairCode?: string }) {
  const r = useRouter(), [c, setC] = useState(settings), [msg, setMsg] = useState(""), [code, setCode] = useState(pairCode);
  const save = async (body: Record<string, unknown>) => { const res = await fetch("/api/content/settings", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); const j = await res.json(); setMsg(res.ok ? "Saved" : j.error ?? "Not saved"); if (j.settings?.telegram) setCode(j.settings.telegram.pairCode); r.refresh(); };
  const togAuto = (p: PlatformId) => setC({ ...c, autoPost: c.autoPost?.includes(p) ? c.autoPost.filter((x) => x !== p) : [...(c.autoPost ?? []), p] });
  const togPlat = (p: PlatformId) => setC({ ...c, platforms: c.platforms.includes(p) ? c.platforms.filter((x) => x !== p) : [...c.platforms, p] });
  return (
    <div>
      <div className="card">
        <label><input type="checkbox" checked={c.on} onChange={(e) => setC({ ...c, on: e.target.checked })} /> Make a content idea and an edit every day</label>
        <div className="row" style={{ marginTop: 6 }}>
          <span>Idea at <input type="time" value={c.briefTime} onChange={(e) => setC({ ...c, briefTime: e.target.value })} /></span>
          <span>Editing starts at <input type="time" value={c.editTime} onChange={(e) => setC({ ...c, editTime: e.target.value })} /> (or when you press Start)</span>
          <span>Video length <input className="n" type="number" min={8} max={60} value={c.seconds} onChange={(e) => setC({ ...c, seconds: +e.target.value })} /> s</span>
          <span>On-screen text <select value={c.screenLang} onChange={(e) => setC({ ...c, screenLang: e.target.value as never })}>{LANGS.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></span>
        </div>
        <p className="mute">Times are the server&apos;s local time (Jakarta by default).</p>
      </div>
      <div className="card"><b>Platforms and posting times</b>
        <table className="small"><tbody>{PLATFORMS.map((p) => <tr key={p.id}><td><label><input type="checkbox" checked={c.platforms.includes(p.id)} onChange={() => togPlat(p.id)} /> {p.name}</label></td><td><input type="time" value={c.postTimes[p.id] ?? "16:00"} onChange={(e) => setC({ ...c, postTimes: { ...c.postTimes, [p.id]: e.target.value } })} /></td><td className="mute">{p.kind}, {p.w}x{p.h}</td><td>{META.includes(p.id) ? <label title="After you approve the day's final edit, KCMAS posts it at this time. Needs META_TOKEN, META_PAGE_ID and PUBLIC_BASE_URL in webapp/.env."><input type="checkbox" checked={!!c.autoPost?.includes(p.id)} onChange={() => togAuto(p.id)} /> post by itself</label> : <span className="mute">you post it</span>}</td></tr>)}</tbody></table>
        <p className="mute">Starting points: midday in the Gulf and morning in Europe while you are awake to post. Change them once you see your own results. LinkedIn is skipped at weekends.</p>
      </div>
      <div className="card"><b>Caption languages per line</b>
        <table className="small"><tbody>{LINES.map((l) => <tr key={l.id}><td>{l.name}</td><td>{LANGS.map((g) => <label key={g.id} style={{ marginRight: 8 }}><input type="checkbox" checked={c.lineLangs[l.id]?.includes(g.id)} onChange={() => setC({ ...c, lineLangs: { ...c.lineLangs, [l.id]: c.lineLangs[l.id]?.includes(g.id) ? c.lineLangs[l.id].filter((x) => x !== g.id) : [...(c.lineLangs[l.id] ?? []), g.id] } })} /> {g.id}</label>)}</td></tr>)}</tbody></table>
        <p className="mute">Captions other than English are checked by the Linguist agent before they reach you; without a language model only its rule checks run, so have a native speaker look.</p>
      </div>
      <div className="card"><b>Learned from your change requests</b>
        {tasteText(c.style).length ? <>
          <ul className="small">{tasteText(c.style).map((t) => <li key={t}>{t}</li>)}</ul>
          <p className="mute">Every new day starts from these. {c.style?.notes[0] ? `Last request: "${c.style.notes[0].text}".` : ""}</p>
          <button className="btn alt" onClick={async () => { await save({ resetStyle: true }); setC({ ...c, style: undefined }); }}>Forget these</button>
        </> : <p className="mute">Nothing yet. When you ask for a change (for example &quot;text too fast&quot;), it stays for the next days. Telegram: /style.</p>}
      </div>
      <div className="card"><b>Your buying windows</b> <span className="mute">(the topic analysis favours a line inside its window; dates are yours to set)</span>
        <table className="small"><tbody>{c.seasons.map((x, i) => <tr key={i}>
          <td><input value={x.name} onChange={(e) => { const s = [...c.seasons]; s[i] = { ...x, name: e.target.value }; setC({ ...c, seasons: s }); }} /></td>
          <td><input type="date" value={x.from} onChange={(e) => { const s = [...c.seasons]; s[i] = { ...x, from: e.target.value }; setC({ ...c, seasons: s }); }} /> to <input type="date" value={x.to} onChange={(e) => { const s = [...c.seasons]; s[i] = { ...x, to: e.target.value }; setC({ ...c, seasons: s }); }} /></td>
          <td>{LINES.map((l) => <label key={l.id} style={{ marginRight: 6 }}><input type="checkbox" checked={x.lines.includes(l.id)} onChange={() => { const s = [...c.seasons]; s[i] = { ...x, lines: x.lines.includes(l.id) ? x.lines.filter((y) => y !== l.id) : [...x.lines, l.id] }; setC({ ...c, seasons: s }); }} /> {l.id}</label>)}</td>
          <td><button className="btn alt" onClick={() => setC({ ...c, seasons: c.seasons.filter((_, j) => j !== i) })}>Remove</button></td></tr>)}</tbody></table>
        <button className="btn alt" onClick={() => setC({ ...c, seasons: [...c.seasons, { name: "New window", lines: [], from: new Date().toISOString().slice(0, 10), to: new Date().toISOString().slice(0, 10) }] })}>Add a window</button>
      </div>
      <div className="row"><button className="btn" onClick={() => save({ ...c, telegram: undefined })}>Save schedule</button><span className="mute" role="status">{msg}</span></div>
      <div className="card"><b>Telegram</b>
        {!tokenSet ? <ol style={{ margin: "6px 0" }}>
          <li>In Telegram, open @BotFather, send /newbot and follow the steps. It gives you a token.</li>
          <li>Put it in <code>webapp/.env</code> as <code>TELEGRAM_CONTENT_BOT_TOKEN=...</code> (never in git), then restart the app.</li>
          <li>Come back here and press &quot;Make a pairing code&quot;.</li></ol>
          : paired ? <p>Paired. The daily idea, the final preview and the files come to your Telegram chat. <button className="btn alt" onClick={() => save({ unpair: true })}>Unpair</button></p>
          : <p>Token found. <button className="btn alt" onClick={() => save({ pair: true })}>Make a pairing code</button>{code && <> Send <code>/pair {code}</code> to your bot. The code works once.</>}</p>}
        <p className="mute">The app asks Telegram for new messages, so it needs no public address. Only your paired chat is answered. Bots can download files up to 20 MB from Telegram; upload larger clips here.</p>
      </div>
    </div>
  );
}
