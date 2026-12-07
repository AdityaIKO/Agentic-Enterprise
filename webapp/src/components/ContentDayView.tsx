"use client";
/** Today's content: the brief, the team's work, the final edit for every platform, your decision, and the ready-to-post files. Nothing is posted by the app. */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PLATFORMS, LANGS } from "@/lib/agents/content";
import { LINES } from "@/lib/content/lines";
import { ANGLES } from "@/lib/content/plan";
import type { ContentDay, Render, Review } from "@/lib/content/types";

/** Upload of the owner's CapCut export for one platform, before the OK. The server measures and checks it. */
function Polish({ day, platform, done }: { day: ContentDay; platform: string; done: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  return <label className="btn alt" style={{ cursor: "pointer" }} title="An MP4 exported from CapCut; the agents check length, size, shape, loudness and black frames">
    {busy ? "Checking…" : "Replace with polished file"}
    <input type="file" accept="video/mp4,.mp4,.m4v" style={{ display: "none" }} disabled={busy} onChange={async (e) => {
      const f = e.target.files?.[0]; if (!f) return; setBusy(true); const fd = new FormData(); fd.append("file", f); fd.append("date", day.date); fd.append("platform", platform);
      const j = await fetch("/api/content/polish", { method: "POST", body: fd }).then((x) => x.json()).catch(() => ({ error: "Upload failed" })); setBusy(false); e.target.value = "";
      done(j.ok ? `Polished file accepted for ${pname(platform)}.${j.notes?.length ? ` Note: ${j.notes.join("; ")}.` : ""} Text and effects added in CapCut were not reviewed by the agents.` : `Not used: ${j.error}`);
    }} /></label>;
}

const file = (p: string, download?: string) => `/api/content/file?p=${encodeURIComponent(p)}${download ? `&download=${encodeURIComponent(download)}` : ""}`;
const pname = (id: string) => PLATFORMS.find((p) => p.id === id)?.name ?? id;
const STATUS: Record<string, string> = { brief: "Idea ready", editing: "Editing", "in-review": "In review", "awaiting-owner": "Waiting for your OK", approved: "Approved", changes: "Re-editing after your changes", skipped: "Skipped", done: "All packages delivered", failed: "Editing failed" };

function Media({ r, h = 360 }: { r: Render; h?: number }) {
  if (r.error || !r.file) return <p className="bad">Render failed: {r.error}</p>;
  return r.kind === "video" ? <video src={file(r.file)} poster={r.thumb ? file(r.thumb) : undefined} controls playsInline preload="none" style={{ width: "100%", maxHeight: h, background: "#000" }} />
    : <img src={file(r.file)} alt={pname(r.platform)} style={{ width: "100%", maxHeight: h, objectFit: "contain", background: "#111" }} />;
}
function Notes({ reviews, platform }: { reviews: Review[]; platform?: string }) {
  return <table className="small"><tbody>{reviews.map((r) => {
    const cs = r.checks.filter((c) => !c.ok && (!platform || !c.id.includes(":") || c.id.startsWith(`${platform}:`)));
    return <tr key={r.role}><td style={{ whiteSpace: "nowrap" }}><b>{r.role}</b><br /><span className="mute">{r.score}/5</span></td><td>{cs.length ? <ul style={{ margin: 0, paddingLeft: 16 }}>{cs.map((c) => <li key={c.id} className={c.level === "fail" ? "bad" : ""}>{c.level === "fail" ? "Must fix: " : ""}{c.note}</li>)}</ul> : <span className="mute">No notes</span>}</td></tr>;
  })}</tbody></table>;
}

export function ContentDayView({ day, captions, job, footage }: { day: ContentDay | null; captions: Record<string, { lang: string; text: string }[]>; job: boolean; footage?: string }) {
  const r = useRouter(), [busy, setBusy] = useState(false), [msg, setMsg] = useState(""), [text, setText] = useState(""), [line, setLine] = useState(""), [angle, setAngle] = useState("");
  const live = day?.status === "editing" || day?.status === "changes" || job;
  useEffect(() => { if (!live) return; const t = setInterval(() => r.refresh(), 5000); return () => clearInterval(t); }, [live, r]);
  const post = async (body: Record<string, unknown>) => { setBusy(true); const res = await fetch("/api/content/day", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); const j = await res.json().catch(() => ({})); setBusy(false); setMsg(j.error ?? j.message ?? ""); r.refresh(); };

  if (!day) return (
    <div className="card"><p>No content planned for today yet. The idea of the day is made automatically at the brief time (Schedule tab), or now:</p>
      <button className="btn" disabled={busy} onClick={() => post({ action: "brief" })}>Make today&apos;s idea now</button> <span className="mute">{msg}</span></div>);

  const final = day.versions.find((v) => v.id === day.chosen), leads = day.versions.filter((v) => !v.id.endsWith("F"));
  return (
    <div>
      <div className="card">
        <div className="row"><b style={{ fontSize: 18 }}>{day.title}</b><span className="tag">{STATUS[day.status] ?? day.status}</span>{day.test && <span className="tag high">test footage</span>}<span className="mute">{day.date}</span></div>
        <ul style={{ margin: "8px 0" }}>{day.why.map((w, i) => <li key={i}>{w}</li>)}</ul>
        {day.footage && <p style={{ margin: "4px 0", whiteSpace: "pre-line" }}><b>Footage you chose:</b> {footage} <a href="/content?tab=library">Change in the Library tab</a></p>}
        {!day.footage && <p style={{ margin: "4px 0" }}><b>Footage:</b> the editor chooses from the library. <a href="/content?tab=library">Choose it yourself</a> (tick files in the Library tab).</p>}
        <p style={{ margin: "4px 0" }}><b>Footage needed:</b> {day.needs.map((n) => <span key={n.shot} className={"tag " + (n.have >= n.min ? "ok" : "medium")}>{n.shot} {n.have}/{n.min}</span>)} {day.needs.some((n) => n.have < n.min) && <span className="mute">Add clips or photos in the Library tab (or send them to the Telegram bot).</span>}</p>
        <p style={{ margin: "4px 0" }}><b>Platforms and posting times:</b> {day.platforms.map((p) => <span key={p.platform} className="tag">{pname(p.platform)} {p.time}{day.packaged[p.platform] ? " · sent" : ""}</span>)}</p>
        <p style={{ margin: "4px 0" }}><b>Captions:</b> {day.langs.map((l) => LANGS.find((x) => x.id === l)?.name ?? l).join(", ")}. <b>On-screen text:</b> {LANGS.find((x) => x.id === day.screenLang)?.name}. <b>Video length:</b> about {day.seconds} s.</p>
        {["brief", "failed", "skipped"].includes(day.status) && (
          <div className="row" style={{ marginTop: 8 }}>
            <button className="btn" disabled={busy || job} onClick={() => post({ action: "edit" })}>Start editing now</button>
            <select value={line} onChange={(e) => setLine(e.target.value)}><option value="">Any line</option>{LINES.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
            <select value={angle} onChange={(e) => setAngle(e.target.value)}><option value="">Any angle</option>{ANGLES.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
            <button className="btn alt" disabled={busy} onClick={() => post({ action: "brief", line, angle })}>Another idea</button>
            {day.status === "brief" && <button className="btn alt" disabled={busy} onClick={() => post({ action: "skip" })}>Skip today</button>}
          </div>)}
        {day.status === "brief" && day.needs.some((n) => n.have < n.min) && <p>Editing waits for the footage above. Upload it, or press Start editing now to use what there is.</p>}
        {live && <p><b>The team is working on it.</b> <span className="mute">Editing takes a few minutes; this page updates by itself.</span></p>}
        <p className="mute" role="status">{msg}</p>
      </div>

      {final && (
        <div className="card pending">
          <div className="row"><b style={{ fontSize: 16 }}>Final edit</b><span className="tag">score {final.score}</span>
            {day.status === "awaiting-owner" && <><button className="btn" disabled={busy} onClick={() => post({ action: "approve" })}>OK to post</button><button className="btn alt" disabled={busy} onClick={() => post({ action: "skip" })}>Skip today</button></>}
            {["approved", "done"].includes(day.status) && <a className="btn" href={`/api/content/zip?date=${day.date}`}>Download all (ZIP)</a>}
          </div>
          {day.status === "awaiting-owner" && <div className="row" style={{ marginTop: 8 }}><input style={{ flex: 1, minWidth: 260 }} value={text} onChange={(e) => setText(e.target.value)} placeholder="What should change? e.g. shorter, brighter, no music, bigger text, different opening" /><button className="btn alt" disabled={busy || text.trim().length < 3} onClick={() => post({ action: "changes", text })}>Ask for changes</button></div>}
          {msg && <p role="status"><b>{msg}</b></p>}
          <p className="mute">At each posting time the file and its captions are ready here, in the ZIP and in Telegram, and you post them. Only Facebook and Instagram formats you ticked "post by itself" for on the Schedule tab are posted by KCMAS, and only after your OK.</p>
          <ul>{day.log.filter((l) => l.who === "Supervisor" && !/^Sent to the owner/.test(l.text)).slice(-2).map((l, i) => <li key={i}>{l.text}</li>)}</ul>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(300px,1fr))", gap: 14 }}>
            {final.renders.map((x) => (
              <div className="card" key={x.platform} style={{ margin: 0 }}>
                <div className="row"><b>{pname(x.platform)}</b><span className="tag">{x.plan.w}x{x.plan.h}</span>{x.measured?.duration && <span className="tag">{x.measured.duration.toFixed(1)} s</span>}{x.measured?.loudness !== undefined && <span className="tag">{x.measured.loudness} LUFS</span>}<span className="tag">{day.platforms.find((p) => p.platform === x.platform)?.time}</span></div>
                <div style={{ margin: "8px 0" }}><Media r={x} /></div>
                {x.polished && <p style={{ margin: "4px 0" }}><span className="tag medium">Polished in CapCut</span> <span className="mute">by {x.polished.by}; text and effects added there were not reviewed by the agents.</span></p>}
                {x.kind === "video" && x.file && day.status === "awaiting-owner" && <div className="row" style={{ margin: "4px 0" }}>
                  <a className="btn alt" href={`/api/content/capcut?date=${day.date}&platform=${x.platform}`} title="Clean shots, music, captions (.srt), end card, logo, the agents' cut and a README">CapCut pack</a>
                  <Polish day={day} platform={x.platform} done={(m) => { setMsg(m); r.refresh(); }} /></div>}
                {x.file && ["approved", "done"].includes(day.status) && <a className="btn alt" href={file(x.file, `KrakaCoal_${day.line}_${x.platform}_${day.date}.${x.file.split(".").pop()}`)}>Download</a>}
                {(captions[x.platform] ?? []).map((c) => <details key={c.lang} style={{ marginTop: 6 }}><summary>Caption {c.lang}</summary><pre dir={LANGS.find((l) => l.name === c.lang)?.rtl ? "rtl" : "ltr"}>{c.text}</pre><button className="btn alt" onClick={() => navigator.clipboard?.writeText(c.text)}>Copy</button></details>)}
                <details style={{ marginTop: 6 }}><summary>Team notes</summary><Notes reviews={final.reviews} platform={x.platform} /></details>
              </div>))}
          </div>
        </div>)}

      {leads.length > 0 && (
        <details className="card"><summary><b>How the team got there</b> ({leads.length} cut(s) compared)</summary>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(240px,1fr))", gap: 12, marginTop: 8 }}>
            {leads.map((v) => <div key={v.id} className="card" style={{ margin: 0 }}><b>Version {v.variant}</b> <span className="mute">round {v.round}, score {v.score}</span>{v.renders.filter((x) => x.kind === "video").slice(0, 1).map((x) => <div key={x.platform} style={{ marginTop: 6 }}><Media r={x} h={300} /></div>)}<details><summary>Notes</summary><Notes reviews={v.reviews} /></details></div>)}
          </div>
          <h4>Log</h4><table className="small"><tbody>{day.log.map((l, i) => <tr key={i}><td className="mute" style={{ whiteSpace: "nowrap" }}>{new Date(l.t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</td><td>{l.who}</td><td>{l.text}</td></tr>)}</tbody></table>
        </details>)}
    </div>
  );
}
