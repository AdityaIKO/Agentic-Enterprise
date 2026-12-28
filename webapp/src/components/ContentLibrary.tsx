"use client";
/** Asset library: upload photos, clips and music with their product line and shot type; see quality notes; fix tags; archive.
 *  Tick files to choose today's footage: the editor then cuts only those (or those first), in the order they were ticked. */
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { send } from "./Actions";
import { Icon } from "./Icon";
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
    setBusy(true); const all = Array.from(files), done: string[] = [];
    for (const [i, x] of all.entries()) {                                                               // one at a time: the web address takes at most 100 MB in one go, and you see how far it is
      setMsg([...done, `${x.name}: uploading, ${i + 1} of ${all.length} …`]); const f = new FormData(); f.append("file", x); f.append("line", line); f.append("shot", shot); f.append("note", note); f.append("rights", rights ? "yes" : "no");
      const res = await fetch("/api/content/assets", { method: "POST", body: f }).catch(() => null), j = await res?.json().catch(() => null), y = j?.results?.[0] as { ok: boolean; error?: string; level?: string; flags?: string[] } | undefined;
      done.push(y?.ok ? `${x.name}: added (${y.level}${y.flags?.length ? `: ${y.flags.join("; ")}` : ""})` : `${x.name}: not added. ${y?.error ?? j?.error ?? (res?.status === 413 ? "Over the web address a file may have at most 100 MB. Trim it, or open KCMAS on the Mac itself (http://localhost:3000)." : "The upload broke off. Try this file again.")}`);
    }
    setBusy(false); setMsg(done);
    if (input.current) input.current.value = ""; r.refresh();
  };
  const patch = async (id: string, body: Record<string, unknown>) => { if (await send(`/api/content/assets/${id}`, body, "PATCH")) r.refresh(); };
  const [look, setLook] = useState<ContentAsset | null>(null);
  const live = assets.filter((a) => !a.archived), count = (l: string) => live.filter((a) => a.line === l && a.kind !== "music").length, [over, setOver] = useState(false), [names, setNames] = useState<string[]>([]);
  const drop = (l: FileList | null) => { if (!l?.length || !input.current) return; const d = new DataTransfer(); for (const x of Array.from(l)) d.items.add(x); input.current.files = d.files; setNames(Array.from(l).map((x) => x.name)); };
  return (
    <div>
      <details className="card more" open={!live.length || msg.length > 0 || undefined}><summary>Add photos, clips or music</summary>
        <label onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); drop(e.dataTransfer.files); }} className="empty" style={{ display: "block", cursor: "pointer", borderColor: over ? "var(--fire)" : undefined }}><b>{names.length ? `${names.length} ${names.length === 1 ? "file" : "files"} chosen` : "Drop files here, or click to choose"}</b>{names.length ? names.slice(0, 4).join(", ") + (names.length > 4 ? ` and ${names.length - 4} more` : "") : "JPG, PNG, WebP, MP4, MOV, MP3 or M4A. Up to 100 MB each over the web address, 300 MB on the Mac itself"}<input ref={input} type="file" multiple className="hide" onChange={(e) => setNames(Array.from(e.target.files ?? []).map((x) => x.name))} accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm,.m4v,audio/mpeg,audio/mp4,audio/wav,.m4a" /></label>
        <div className="form-grid"><label><span>Product</span><select value={line} onChange={(e) => setLine(e.target.value)}><option value="">Choose</option>{LINES.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}<option value="all">All products (music, factory)</option></select></label>
          <label><span>What it shows</span><select value={shot} onChange={(e) => setShot(e.target.value)}><option value="">Choose</option>{SHOT_TYPES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label><span>Note</span><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" /></label></div>
        {shot && <p className="mute" style={{ margin: "8px 0 0" }}>{SHOT_TYPES.find((s) => s.id === shot)?.hint}.</p>}
        <label style={{ display: "block", margin: "14px 0" }}><input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} /> These are mine, or I may use them in adverts</label>
        <button className="btn go" disabled={busy || !line || !shot || !names.length} onClick={async () => { await upload(); setNames([]); }}>{busy ? "Uploading…" : "Add to the library"}</button>
        {msg.length > 0 && <ul className="tight" style={{ marginTop: 12 }} role="status">{msg.map((m, i) => <li key={i}>{m}</li>)}</ul>}
        <p className="mute" style={{ margin: "14px 0 0" }}>What makes posts look good: daylight, a clean background, the charcoal filling the frame, held still. Film upright, 3 to 10 seconds per clip. At least 1080 pixels wide. On an iPhone choose Settings, Camera, Formats, Most Compatible.</p>
      </details>
      <div className="row"><button className="chip" aria-pressed={!fLine} onClick={() => setFLine("")}>All <i>{live.length}</i></button>{LINES.map((l) => <button key={l.id} className="chip" aria-pressed={fLine === l.id} onClick={() => setFLine(l.id)}>{l.name.replace(" charcoal", "").replace("Hardwood: ", "")} <i>{count(l.id)}</i></button>)}<button className="chip" aria-pressed={fLine === "all"} onClick={() => setFLine("all")}>Shared <i>{live.filter((a) => a.line === "all").length}</i></button>
        <select value={fKind} onChange={(e) => setFKind(e.target.value)} aria-label="Kind of file" style={{ marginInlineStart: "auto" }}><option value="">Everything</option><option value="video">Clips</option><option value="image">Photos</option><option value="music">Music</option></select></div>
      {(sel.length > 0 || picks) && <div className="card pending" style={{ position: "sticky", top: 74, zIndex: 5 }}>
        <div className="row" style={{ margin: 0 }}><b>{sel.length ? `${sel.length} for today` : "Chosen for today"}</b><span className="mute">{(sel.length ? sel : picks ? ownerOrder(picks) : []).map((id, i) => `#${nums.get(id) ?? "?"}${i === 0 ? " opens" : ""}`).join(", ")}</span></div>
        <div className="row" style={{ marginBottom: 0 }}><button className="btn sm go" disabled={busy || !sel.length || dayStatus === "editing"} onClick={() => choose("only", true)}>Edit with only these</button><button className="btn sm alt" disabled={busy || !sel.length || dayStatus === "editing"} onClick={() => choose("plus", true)}>These first, then the library</button><button className="btn sm alt" disabled={busy || !sel.length} onClick={() => choose("only", false)}>Save for later</button><button className="btn sm alt" disabled={busy} onClick={clear}>Clear</button></div>
        {pickMsg && <p role="status" style={{ margin: "10px 0 0", whiteSpace: "pre-line" }}>{pickMsg}</p>}</div>}
      {!shown.length && <div className="empty"><b>Nothing here yet</b>{live.length ? "Choose another product or kind." : "Your own photos make the posts. Five good ones per product are a strong start."}</div>}
      <div className="media-grid" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(158px,1fr))" }}>{shown.map((a) => { const no = whyNotUsable(a), at = sel.indexOf(a.id); return (
        <article key={a.id} className="media-card" style={at >= 0 ? { borderColor: "var(--fire)", boxShadow: "0 0 0 2px var(--fire)" } : undefined}>
          {a.kind === "music" ? <div style={{ padding: 12 }}><audio src={file(a.file)} controls preload="none" style={{ width: "100%" }} /></div> : a.thumb && <div style={{ position: "relative" }}><button type="button" disabled={!!no} onClick={() => toggle(a.id)} aria-pressed={at >= 0} title={no ?? "Use it today"} style={{ all: "unset", display: "block", position: "relative", cursor: no ? "default" : "pointer", width: "100%" }}><img src={file(a.thumb)} alt={a.original} loading="lazy" style={{ aspectRatio: "1", objectFit: "cover" }} />{at >= 0 && <b className="count" style={{ position: "absolute", top: 10, right: 10, width: 28, height: 28, borderRadius: 14, fontSize: 14 }}>{at + 1}</b>}{a.kind === "video" && <span className="tag" style={{ position: "absolute", left: 10, bottom: 10 }}>{a.duration?.toFixed(0)} s</span>}</button>
            <button type="button" className="look" onClick={() => setLook(a)} aria-label={`${a.kind === "video" ? "Play" : "Look at"} ${a.original}`} title={a.kind === "video" ? "Play" : "Look"}><Icon name={a.kind === "video" ? "play" : "zoom"} size={18} /></button></div>}
          <div className="in"><div className="row" style={{ margin: 0, gap: 6, flexWrap: "nowrap" }}><b>#{nums.get(a.id)}</b><span className="mute small" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.original}</span></div>
            {a.kind === "music" && <label className="small"><input type="checkbox" disabled={!!no} checked={at >= 0} onChange={() => toggle(a.id)} /> Use it today</label>}
            {a.quality.level !== "good" && <p className={`small ${a.quality.level === "bad" ? "bad" : "warn"}`} style={{ margin: "6px 0 0" }}>{a.quality.level === "bad" ? "Not used. " : ""}{a.quality.flags[0]}</p>}
            <details className="small" style={{ marginTop: 6 }}><summary className="mute">{lineName(a.line).replace(" charcoal", "")}, used {a.used.length} times</summary>
              {a.kind !== "music" && <div style={{ display: "grid", gap: 6, marginTop: 8 }}><select aria-label="Product" value={a.line} onChange={(e) => patch(a.id, { line: e.target.value })}>{LINES.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}<option value="all">All products</option></select><select aria-label="What it shows" value={a.shot} onChange={(e) => patch(a.id, { shot: e.target.value })}>{SHOT_TYPES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>}
              {a.quality.flags.length > 1 && <ul className="tight">{a.quality.flags.slice(1).map((f, i) => <li key={i}>{f}</li>)}</ul>}
              <div className="row" style={{ marginBottom: 0 }}>{!a.rights && <button className="btn sm" onClick={() => patch(a.id, { rights: true })}>I may use it</button>}<button className="btn sm alt" onClick={() => patch(a.id, { archived: true })} title="Hidden from the editor; the file is kept">Hide</button></div></details></div>
        </article>); })}</div>
      {look && <Look a={look} n={nums.get(look.id)} no={whyNotUsable(look)} on={sel.includes(look.id)} toggle={() => toggle(look.id)} close={() => setLook(null)} />}
    </div>
  );
}

/** One photo or clip in full, to judge it before it is used. */
function Look({ a, n, no, on, toggle, close }: { a: ContentAsset; n?: number; no: string | null; on: boolean; toggle: () => void; close: () => void }) {
  const box = useRef<HTMLDialogElement>(null), [bad, setBad] = useState(false); useEffect(() => { box.current?.showModal(); }, []);
  return <dialog ref={box} className="viewer" onClose={close} onClick={(e) => { if (e.target === box.current) box.current?.close(); }} aria-label={a.original}>
    {a.kind === "video" ? <video src={file(a.file)} poster={a.thumb ? file(a.thumb) : undefined} controls autoPlay playsInline onError={() => setBad(true)} /> : <img src={file(a.file)} alt={a.original} />}
    {bad && <p className="warn">This browser cannot play this kind of clip. Open KCMAS in Safari to watch it. For your posts the clip works all the same.</p>}
    <div className="row"><b>#{n}</b><span className="mute small">{a.original}{a.w && a.h ? `, ${a.w} x ${a.h}` : ""}{a.duration ? `, ${a.duration.toFixed(0)} s` : ""}</span><button type="button" className="btn sm" disabled={!!no} title={no ?? undefined} onClick={toggle}>{on ? "Chosen for today" : "Use it today"}</button><button type="button" className="btn sm alt" autoFocus onClick={() => box.current?.close()}>Close</button></div>
  </dialog>;
}
