"use client";
/** Asset library: upload photos, clips and music with their product line and shot type; see quality notes; fix tags; archive.
 *  Tick files to choose today's footage: the editor then cuts only those (or those first), in the order they were ticked. */
import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LINES } from "@/lib/content/lines";
import { SHOT_TYPES, type ContentAsset, type FootagePick } from "@/lib/content/types";
import { numbers, whyNotUsable, ownerOrder } from "@/lib/content/pick";

const file = (p: string) => `/api/content/file?p=${encodeURIComponent(p)}`;
const lineName = (id: string) => LINES.find((l) => l.id === id)?.name ?? "All lines";

export function ContentLibrary({ assets, picks, dayStatus }: { assets: ContentAsset[]; picks?: FootagePick; dayStatus?: string }) {
  const r = useRouter(), input = useRef<HTMLInputElement>(null);
  const [line, setLine] = useState(""), [shot, setShot] = useState(""), [note, setNote] = useState(""), [rights, setRights] = useState(false), [busy, setBusy] = useState(false), [msg, setMsg] = useState<string[]>([]);
  const [fLine, setFLine] = useState(""), [fKind, setFKind] = useState("");
  const nums = useMemo(() => numbers(assets), [assets]);
  const [sel, setSel] = useState<string[]>(() => picks ? ownerOrder(picks) : []), [pickMsg, setPickMsg] = useState("");
  const toggle = (id: string) => setSel((x) => x.includes(id) ? x.filter((y) => y !== id) : [...x, id]);
  const choose = async (mode: "only" | "plus", edit: boolean) => {
    setBusy(true); const post = (body: Record<string, unknown>) => fetch("/api/content/day", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((x) => x.json()).catch(() => ({ error: "Request failed" }));
    const j = await post({ action: "footage", ids: sel, first: sel[0], mode });
    let m = j.error ?? j.message ?? ""; if (!j.error && edit) { const e = await post({ action: "edit" }); m += ` ${e.error ?? e.message ?? ""}`; }
    setBusy(false); setPickMsg(m); r.refresh();
  };
  const clear = async () => { setBusy(true); const j = await fetch("/api/content/day", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "footage-clear" }) }).then((x) => x.json()).catch(() => ({})); setBusy(false); setSel([]); setPickMsg(j.error ?? j.message ?? ""); r.refresh(); };
  const shown = useMemo(() => assets.filter((a) => !a.archived && (!fLine || a.line === fLine) && (!fKind || a.kind === fKind)), [assets, fLine, fKind]);
  const upload = async () => {
    const files = input.current?.files; if (!files?.length) return setMsg(["Choose one or more files"]);
    setBusy(true); setMsg([`Uploading ${files.length} file(s)…`]); const f = new FormData();
    for (const x of Array.from(files)) f.append("file", x); f.append("line", line); f.append("shot", shot); f.append("note", note); f.append("rights", rights ? "yes" : "no");
    const res = await fetch("/api/content/assets", { method: "POST", body: f }); const j = await res.json().catch(() => ({ error: "Upload failed" })); setBusy(false);
    setMsg(j.error ? [j.error] : j.results.map((x: { name: string; ok: boolean; error?: string; level?: string; flags?: string[] }) => x.ok ? `${x.name}: added (${x.level}${x.flags?.length ? `: ${x.flags.join("; ")}` : ""})` : `${x.name}: not added. ${x.error}`));
    if (input.current) input.current.value = ""; r.refresh();
  };
  const patch = async (id: string, body: Record<string, unknown>) => { await fetch(`/api/content/assets/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); r.refresh(); };
  const count = (l: string, k: string) => assets.filter((a) => !a.archived && a.line === l && a.kind === k).length;
  return (
    <div>
      <div className="card">
        <b>Add footage</b>
        <div className="row" style={{ marginTop: 6 }}>
          <input ref={input} type="file" multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm,.m4v,audio/mpeg,audio/mp4,audio/wav,.m4a" />
          <select value={line} onChange={(e) => setLine(e.target.value)}><option value="">Product line…</option>{LINES.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}<option value="all">All lines (music, brand)</option></select>
          <select value={shot} onChange={(e) => setShot(e.target.value)}><option value="">Shot type…</option>{SHOT_TYPES.map((s) => <option key={s.id} value={s.id} title={s.hint}>{s.name}</option>)}</select>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" />
          <label><input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} /> I own these files or may use them in ads</label>
          <button className="btn" disabled={busy || !line || !shot} onClick={upload}>Upload</button>
        </div>
        {shot && <p className="mute" style={{ margin: "4px 0 0" }}>{SHOT_TYPES.find((s) => s.id === shot)?.hint}</p>}
        {msg.length > 0 && <ul style={{ margin: "6px 0 0" }}>{msg.map((m, i) => <li key={i}>{m}</li>)}</ul>}
        <p className="mute" style={{ margin: "6px 0 0" }}>For the best edits: film vertical (9:16) for reels and TikTok, steady, in daylight, clips of 3 to 10 seconds, no music in the clip. Photos as JPEG (on iPhone: Settings, Camera, Formats, Most Compatible). Up to 300 MB per file. The app does not recognise what is in a picture; the tags you choose tell the editor where to use it.</p>
      </div>
      <table className="small"><thead><tr><th>Line</th><th>Clips</th><th>Photos</th></tr></thead><tbody>{LINES.map((l) => <tr key={l.id}><td>{l.name}</td><td>{count(l.id, "video")}</td><td>{count(l.id, "image")}</td></tr>)}<tr><td>Music (all lines)</td><td colSpan={2}>{assets.filter((a) => !a.archived && a.kind === "music").length} track(s)</td></tr></tbody></table>
      <div className="row" style={{ margin: "10px 0" }}><b>Show</b>
        <select value={fLine} onChange={(e) => setFLine(e.target.value)}><option value="">All lines</option>{LINES.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}<option value="all">Shared (all lines)</option></select>
        <select value={fKind} onChange={(e) => setFKind(e.target.value)}><option value="">Photos, clips and music</option><option value="video">Clips</option><option value="image">Photos</option><option value="music">Music</option></select>
        <span className="mute">{shown.length} item(s)</span></div>
      <div className="card" style={{ position: "sticky", top: 0, zIndex: 2, background: "var(--bg)", boxShadow: "0 2px 6px rgba(0,0,0,.08)" }}>
        <div className="row"><b>Today&apos;s footage</b>
          <span className="mute">{sel.length ? `${sel.length} ticked, in this order: ${sel.map((id, i) => `#${nums.get(id)}${i === 0 ? " (opening)" : ""}`).join(", ")}` : "Tick photos and clips (and a music track if you want one). The first one ticked opens the video."}</span></div>
        <div className="row" style={{ marginTop: 6 }}>
          <button className="btn" disabled={busy || !sel.length || dayStatus === "editing"} onClick={() => choose("only", true)}>Edit with only these</button>
          <button className="btn alt" disabled={busy || !sel.length || dayStatus === "editing"} onClick={() => choose("plus", true)}>Edit with these + library</button>
          <button className="btn alt" disabled={busy || !sel.length} onClick={() => choose("only", false)} title="Save the choice without starting the edit">Save choice</button>
          {(picks || sel.length > 0) && <button className="btn alt" disabled={busy} onClick={clear}>Clear (editor chooses)</button>}
        </div>
        {picks && <p className="mute" style={{ margin: "6px 0 0" }}>Chosen for today ({picks.mode === "only" ? "only these" : "these first, then the library"}): {ownerOrder(picks).map((id) => `#${nums.get(id) ?? "?"}`).join(", ")}</p>}
        {pickMsg && <p role="status" style={{ margin: "6px 0 0", whiteSpace: "pre-line" }}>{pickMsg}</p>}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(220px,1fr))", gap: 12 }}>
        {shown.map((a) => (
          <div key={a.id} className="card" style={{ margin: 0 }}>
            {a.kind === "music" ? <audio src={file(a.file)} controls preload="none" style={{ width: "100%" }} /> : a.thumb && <img src={file(a.thumb)} alt={a.original} style={{ width: "100%", height: 150, objectFit: "cover", background: "#111" }} />}
            <label className="row" style={{ fontSize: 13, marginTop: 4, wordBreak: "break-all", alignItems: "flex-start" }} title={whyNotUsable(a) ?? "Use this file for today's edit"}>
              <input type="checkbox" disabled={!!whyNotUsable(a)} checked={sel.includes(a.id)} onChange={() => toggle(a.id)} />
              <span><b>#{nums.get(a.id)}</b>{sel.includes(a.id) ? <span className="tag ok">{sel.indexOf(a.id) + 1}</span> : null} <b>{a.original}</b></span></label>
            <div className="mute" style={{ fontSize: 12 }}>{a.kind}{a.w ? ` · ${a.w}x${a.h}` : ""}{a.duration ? ` · ${a.duration.toFixed(1)} s` : ""} · used {a.used.length}x{a.source !== "upload" ? ` · from ${a.source}` : ""}</div>
            <span className={"tag " + (a.quality.level === "good" ? "ok" : a.quality.level === "warn" ? "medium" : "high")}>{a.quality.level === "bad" ? "not used" : a.quality.level}</span>
            {a.quality.flags.length > 0 && <ul style={{ margin: "4px 0", paddingLeft: 16, fontSize: 12 }}>{a.quality.flags.map((f, i) => <li key={i}>{f}</li>)}</ul>}
            {a.kind !== "music" && <div className="row" style={{ marginTop: 4 }}>
              <select value={a.line} onChange={(e) => patch(a.id, { line: e.target.value })}>{LINES.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}<option value="all">All lines</option></select>
              <select value={a.shot} onChange={(e) => patch(a.id, { shot: e.target.value })}>{SHOT_TYPES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>}
            <div className="row" style={{ marginTop: 4 }}>
              {!a.rights && <button className="btn alt" onClick={() => patch(a.id, { rights: true })}>I may use it</button>}
              <button className="btn alt" onClick={() => patch(a.id, { archived: true })} title="Hidden from the editor; the file is kept">Archive</button>
              <span className="mute" style={{ fontSize: 12 }}>{lineName(a.line)}</span>
            </div>
          </div>))}
      </div>
    </div>
  );
}
