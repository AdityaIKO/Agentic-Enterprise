"use client";
/** Asset library: upload photos, clips and music with their product line and shot type; see quality notes; fix tags; archive.
 *  Tick files to choose today's footage: the editor then cuts only those (or those first), in the order they were ticked. */
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { send } from "./Actions";
import { toast } from "./Shell";
import { Icon } from "./Icon";
import { LINES } from "@/lib/content/lines";
import { SHOT_TYPES, type ContentAsset, type FootagePick } from "@/lib/content/types";
import { numbers, whyNotUsable, ownerOrder } from "@/lib/content/pick";
import { mislabelled, saysOf } from "@/lib/content/scenes";
import { stamped } from "@/lib/content/assets";

const file = (p: string) => `/api/content/file?p=${encodeURIComponent(p)}`;
const BIN_DAYS = 30, DAY = 86400000, many = (n: number) => `${n} ${n === 1 ? "file" : "files"}`, usedText = (n: number) => (n === 0 ? "not used yet" : n === 1 ? "used once" : `used ${n} times`);
const lineName = (id: string) => LINES.find((l) => l.id === id)?.name ?? "All lines";

export function ContentLibrary({ assets, posts = [{ slot: 1 }], wishes = [] }: { wishes?: { name: string; missing: string[] }[]; assets: ContentAsset[]; posts?: { slot: number; status?: string; picks?: FootagePick }[] }) {
  const [slot, setSlot] = useState(posts.find((p) => p.picks)?.slot ?? 1), now = posts.find((p) => p.slot === slot), picks = now?.picks, dayStatus = now?.status;
  const r = useRouter(), input = useRef<HTMLInputElement>(null);
  const [line, setLine] = useState(""), [shot, setShot] = useState(""), [note, setNote] = useState(""), [rights, setRights] = useState(false), [busy, setBusy] = useState(false), [msg, setMsg] = useState<string[]>([]);
  const [fLine, setFLine] = useState(""), [fKind, setFKind] = useState("");
  const nums = useMemo(() => numbers(assets), [assets]);
  const [sel, setSel] = useState<string[]>(() => picks ? ownerOrder(picks) : []), [pickMsg, setPickMsg] = useState("");
  const toggle = (id: string) => setSel((x) => x.includes(id) ? x.filter((y) => y !== id) : [...x, id]);
  const choose = async (mode: "only" | "plus", edit: boolean) => {
    setBusy(true); const post = (body: Record<string, unknown>) => fetch("/api/content/day", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((x) => x.json()).catch(() => ({ error: "Request failed" }));
    const j = await post({ action: "footage", slot, ids: sel, first: sel[0], mode });
    let m = j.error ?? j.message ?? ""; if (!j.error && edit) { const e = await post({ action: "edit", slot }); m += ` ${e.error ?? e.message ?? ""}`; }
    setBusy(false); setPickMsg(m); r.refresh();
  };
  const clear = async () => { setBusy(true); const j = await fetch("/api/content/day", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "footage-clear", slot }) }).then((x) => x.json()).catch(() => ({})); setBusy(false); setSel([]); setPickMsg(j.error ?? j.message ?? ""); r.refresh(); };
  const [look, setLook] = useState<ContentAsset | null>(null);
  const [bin, setBin] = useState(false), [undo, setUndo] = useState<{ ids: string[]; note?: string } | null>(null), [sure, setSure] = useState(""), binned = assets.filter((a) => a.archived && !a.gone), editing = dayStatus === "editing";
  useEffect(() => { if (!editing) return; const t = setInterval(() => r.refresh(), 5000); return () => clearInterval(t); }, [editing, r]);          // the buttons come back by themselves when the edit is done
  useEffect(() => { if (!sure) return; const t = setTimeout(() => setSure(""), 6000); return () => clearTimeout(t); }, [sure]);
  const move = async (act: "delete" | "restore" | "erase", ids: string[]) => {
    setBusy(true); const j = await send("/api/content/assets/bin", { act, ids }); setBusy(false); setSure(""); if (!j) return;
    if (act === "delete") { setSel((x) => x.filter((y) => !j.done.includes(y))); setLook(null); setUndo({ ids: j.done, note: [j.note, ...j.refused].filter(Boolean).join(" ") || undefined }); } else { setUndo(null); toast(act === "restore" ? `${many(j.done.length)} back in the library${j.refused.length ? `. ${j.refused.join(" ")}` : ""}` : `${many(j.done.length)} erased`); if (binned.length <= j.done.length) setBin(false); }
    r.refresh();
  };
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
  const again = async (ids: string[]) => { setBusy(true); const j = await send("/api/content/assets/look", { ids }); setBusy(false); if (j) { if (j.message) toast(j.message); r.refresh(); } };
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
        <p className="mute" style={{ margin: "14px 0 0" }}>What makes posts look good: daylight, a clean background, the charcoal filling the frame, held still. Film upright, 3 to 10 seconds per clip. The sound of a clip is taken out when you add it, so voices and wind never get into a post. Videos are silent. A music file is used only in a post where you tick it. At least 1080 pixels wide. On an iPhone choose Settings, Camera, Formats, Most Compatible.</p>
      </details>
      {(wishes.length > 0 || live.some((a) => a.kind !== "music" && !a.sight && !whyNotUsable(a))) && <details className="card more"><summary>What the picture expert says</summary>
        {live.some((a) => a.kind !== "music" && !a.sight && !whyNotUsable(a)) && <p style={{ margin: "10px 0 0" }}>{many(live.filter((a) => a.kind !== "music" && !a.sight && !whyNotUsable(a)).length)} not looked at yet. KCMAS looks at a few every minute, by itself. Until then your label counts.</p>}
        {wishes.length > 0 && <><p style={{ margin: "10px 0 6px" }}>To make posts about these subjects, KCMAS needs at least two good pictures of each. Please film or photograph:</p><ul className="tight">{wishes.map((w) => <li key={w.name}><b>{w.name}:</b> {w.missing.join("; ")}</li>)}</ul></>}</details>}
      <div className="row"><button className="chip" aria-pressed={!fLine} onClick={() => setFLine("")}>All <i>{live.length}</i></button>{LINES.map((l) => <button key={l.id} className="chip" aria-pressed={fLine === l.id} onClick={() => setFLine(l.id)}>{l.name.replace(" charcoal", "").replace("Hardwood: ", "")} <i>{count(l.id)}</i></button>)}<button className="chip" aria-pressed={fLine === "all"} onClick={() => setFLine("all")}>Shared <i>{live.filter((a) => a.line === "all").length}</i></button>
        <select value={fKind} onChange={(e) => setFKind(e.target.value)} aria-label="Kind of file" style={{ marginInlineStart: "auto" }}><option value="">Everything</option><option value="video">Clips</option><option value="image">Photos</option><option value="music">Music</option></select>{(binned.length > 0 || bin) && <button className="chip" aria-pressed={bin} onClick={() => setBin(!bin)}><Icon name="bin" size={16} />Bin <i>{binned.length}</i></button>}</div>
      {undo && <div className="card" role="status" style={{ margin: "12px 0" }}><div className="row" style={{ margin: 0 }}><span><b>{many(undo.ids.length)} deleted.</b> {undo.ids.length === 1 ? "It stays" : "They stay"} in the bin for {BIN_DAYS} days.</span><button className="btn sm alt" disabled={busy} onClick={() => move("restore", undo.ids)}>Put back</button><button className="btn sm alt" onClick={() => setUndo(null)}>OK</button></div>{undo.note && <p className="warn" style={{ margin: "10px 0 0" }}>{undo.note}</p>}</div>}
      {bin && <><div className="card"><div className="row" style={{ margin: 0 }}><span className="mute">Deleted files are erased after {BIN_DAYS} days. Until then you can put them back.</span>{binned.length > 0 && <button className={`btn sm ${sure === "all" ? "no" : "alt"}`} disabled={busy} onClick={() => (sure === "all" ? move("erase", binned.map((a) => a.id)) : setSure("all"))}>{sure === "all" ? `Yes, erase ${many(binned.length)}` : "Empty the bin"}</button>}<button className="btn sm" onClick={() => setBin(false)}>Back to the library</button></div></div>
        <div className="media-grid lib">{binned.map((a) => <article key={a.id} className="media-card">{a.thumb && <img src={file(a.thumb)} alt={a.original} loading="lazy" style={{ aspectRatio: "1", objectFit: "cover", opacity: 0.6 }} />}<div className="in"><div className="name"><b>#{nums.get(a.id)}</b><span className="mute small">{a.original}</span></div><p className="mute small" style={{ margin: "6px 0 10px" }}>{a.deletedAt ? `Erased in ${Math.max(1, Math.ceil((Date.parse(a.deletedAt) + BIN_DAYS * DAY - Date.now()) / DAY))} days` : "Hidden, not erased by itself"}</p><div className="row" style={{ margin: 0, gap: 8 }}><button className="btn sm" disabled={busy} onClick={() => move("restore", [a.id])}>Put back</button><button className={`btn sm ${sure === a.id ? "no" : "alt"}`} disabled={busy} onClick={() => (sure === a.id ? move("erase", [a.id]) : setSure(a.id))}>{sure === a.id ? "Yes, erase" : "Erase now"}</button></div></div></article>)}</div></>}
      {!bin && <>
      {(sel.length > 0 || picks) && <div className="card pending" style={{ position: "sticky", top: 74, zIndex: 5 }}>
        <div className="row" style={{ margin: 0 }}><b>{sel.length ? `${sel.length} for today` : "Chosen for today"}</b>{posts.length > 1 && <span className="chips" role="group" aria-label="For which post">{posts.map((p) => <button type="button" key={p.slot} className="chip" style={{ minHeight: 30 }} aria-pressed={p.slot === slot} onClick={() => setSlot(p.slot)}>Post {p.slot}</button>)}</span>}<span className="mute">{(sel.length ? sel : picks ? ownerOrder(picks) : []).map((id, i) => `#${nums.get(id) ?? "?"}${i === 0 ? " opens" : ""}`).join(", ")}</span></div>
        <div className="row" style={{ marginBottom: 0 }}><button className="btn sm go" disabled={busy || !sel.length || dayStatus === "editing"} onClick={() => choose("only", true)}>Edit with only these</button><button className="btn sm alt" disabled={busy || !sel.length || dayStatus === "editing"} onClick={() => choose("plus", true)}>These first, then the library</button><button className="btn sm alt" disabled={busy || !sel.length} onClick={() => choose("only", false)}>Save for later</button><button className="btn sm alt" disabled={busy} onClick={clear}>Clear</button>{sel.length > 0 && <button className="btn sm alt" disabled={busy} onClick={() => move("delete", sel)} style={{ marginInlineStart: "auto" }}><Icon name="bin" size={16} />Delete {sel.length === 1 ? "it" : `these ${sel.length}`}</button>}</div>
        {editing && <p className="mute" style={{ margin: "10px 0 0" }}>This post is being edited now, which takes a few minutes. The two buttons work again when that is done. <Link href="/content">Watch it under Today</Link></p>}
        {pickMsg && <p role="status" style={{ margin: "10px 0 0", whiteSpace: "pre-line" }}>{pickMsg}</p>}</div>}
      {!shown.length && <div className="empty"><b>Nothing here yet</b>{live.length ? "Choose another product or kind." : "Your own photos make the posts. Five good ones per product are a strong start."}</div>}
      <div className="media-grid lib">{shown.map((a) => { const no = whyNotUsable(a), at = sel.indexOf(a.id); return (
        <article key={a.id} className="media-card" style={at >= 0 ? { borderColor: "var(--fire)", boxShadow: "0 0 0 2px var(--fire)" } : undefined}>
          {a.kind === "music" ? <div style={{ padding: 12 }}><audio src={file(a.file)} controls preload="none" style={{ width: "100%" }} /></div> : a.thumb && <div style={{ position: "relative" }}><button type="button" disabled={!!no} onClick={() => toggle(a.id)} aria-pressed={at >= 0} title={no ?? "Use it today"} style={{ all: "unset", display: "block", position: "relative", cursor: no ? "default" : "pointer", width: "100%" }}><img src={file(a.thumb)} alt={a.original} loading="lazy" style={{ aspectRatio: "1", objectFit: "cover" }} />{at >= 0 && <b className="count" style={{ position: "absolute", top: 10, right: 10, width: 28, height: 28, borderRadius: 14, fontSize: 14 }}>{at + 1}</b>}{a.kind === "video" && <span className="tag" style={{ position: "absolute", left: 10, bottom: 10 }}>{a.duration?.toFixed(0)} s</span>}</button>
            <button type="button" className="look" onClick={() => setLook(a)} aria-label={`${a.kind === "video" ? "Play" : "Look at"} ${a.original}`} title={a.kind === "video" ? "Play" : "Look"}><Icon name={a.kind === "video" ? "play" : "zoom"} size={18} /></button></div>}
          <div className="in"><div className="name"><b>#{nums.get(a.id)}</b><span className="mute small" title={a.original}>{a.original}</span><button type="button" className="binit" disabled={busy} onClick={() => move("delete", [a.id])} aria-label={`Delete ${a.original}`} title="Delete"><Icon name="bin" size={17} /></button></div>
            {a.kind === "music" && <label className="small"><input type="checkbox" disabled={!!no} checked={at >= 0} onChange={() => toggle(a.id)} /> Use it today</label>}
            {a.quality.level !== "good" && <p className={`small ${a.quality.level === "bad" ? "bad" : "warn"}`} style={{ margin: "6px 0 0" }}>{a.quality.level === "bad" ? "Not used. " : ""}{a.quality.flags[0]}</p>}
            {a.kind !== "music" && !no && <p className="small mute" style={{ margin: "6px 0 0" }}>{a.sight ? a.sight.shows : "Not looked at yet"}{a.sight?.open === 0 ? <span className="warn"> Not clear enough to open a post.</span> : null}{stamped(a) && <span className="warn"> {a.vision?.watermark ? "A stamp or watermark" : "Another company's name"} is on it, so the team does not use it. Send the original without it.</span>}</p>}
            <details className="small" style={{ marginTop: 6 }}><summary className="mute">{lineName(a.line).replace(" charcoal", "")}, {usedText(a.used.length)}</summary>
              {a.kind !== "music" && <>{a.sight && <p className="mute" style={{ margin: "6px 0 0" }}>{saysOf(a)}{mislabelled(a) ? <span className="warn"> Your label says something else; the picture counts.</span> : null}</p>}<div className="tags2"><select aria-label="Product" value={a.line} onChange={(e) => patch(a.id, { line: e.target.value })}>{LINES.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}<option value="all">All products</option></select><select aria-label="What it shows" value={a.shot} onChange={(e) => patch(a.id, { shot: e.target.value })}>{SHOT_TYPES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>{!no && <button type="button" className="btn sm alt" style={{ marginTop: 8 }} disabled={busy} onClick={() => void again([a.id])}>{a.sight ? "Look again" : "Look now"}</button>}</>}
              {a.quality.flags.length > 1 && <ul className="tight">{a.quality.flags.slice(1).map((f, i) => <li key={i}>{f}</li>)}</ul>}
              <div className="row" style={{ marginBottom: 0 }}>{!a.rights && <button className="btn sm" onClick={() => patch(a.id, { rights: true })}>I may use it</button>}</div></details></div>
        </article>); })}</div></>}
      {look && <Look a={look} n={nums.get(look.id)} no={whyNotUsable(look)} on={sel.includes(look.id)} toggle={() => toggle(look.id)} remove={() => move("delete", [look.id])} close={() => setLook(null)} />}
    </div>
  );
}

/** One photo or clip in full, to judge it before it is used. */
function Look({ a, n, no, on, toggle, remove, close }: { a: ContentAsset; n?: number; no: string | null; on: boolean; toggle: () => void; remove: () => void; close: () => void }) {
  const box = useRef<HTMLDialogElement>(null), [bad, setBad] = useState(false); useEffect(() => { box.current?.showModal(); }, []);
  return <dialog ref={box} className="viewer" onClose={close} onClick={(e) => { if (e.target === box.current) box.current?.close(); }} aria-label={a.original}>
    {a.kind === "video" ? <video src={file(a.file)} poster={a.thumb ? file(a.thumb) : undefined} controls autoPlay playsInline onError={() => setBad(true)} /> : <img src={file(a.file)} alt={a.original} />}
    {bad && <p className="warn">This browser cannot play this kind of clip. Open KCMAS in Safari to watch it. For your posts the clip works all the same.</p>}
    <div className="row"><b>#{n}</b><span className="mute small">{a.original}{a.w && a.h ? `, ${a.w} x ${a.h}` : ""}{a.duration ? `, ${a.duration.toFixed(0)} s` : ""}</span><button type="button" className="btn sm" disabled={!!no} title={no ?? undefined} onClick={toggle}>{on ? "Chosen for today" : "Use it today"}</button><button type="button" className="btn sm alt" onClick={remove}><Icon name="bin" size={16} />Delete</button><button type="button" className="btn sm alt" autoFocus onClick={() => box.current?.close()}>Close</button></div>
  </dialog>;
}
