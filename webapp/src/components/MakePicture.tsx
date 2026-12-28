"use client";
/** Make a picture now: your own photo, the brand's layouts, words from the spec. The same renderer and checks as the daily content; nothing is posted. */
import { useState } from "react";
import { PLATFORMS, LANGS, type PlatformId } from "@/lib/agents/content";
import { LINES } from "@/lib/content/lines";
import { ANGLES } from "@/lib/content/plan";
import type { ContentAsset } from "@/lib/content/types";

interface Pic { platform: string; name: string; w: number; h: number; file: string; error?: string; caption: string }
const url = (f: string, dl?: string) => `/api/content/file?p=${encodeURIComponent(f)}${dl ? `&download=${encodeURIComponent(dl)}` : ""}`, PICS = PLATFORMS.filter((p) => p.kind === "image");

export function MakePicture({ photos }: { photos: Pick<ContentAsset, "id" | "file" | "thumb" | "line" | "original">[] }) {
  const [line, setLine] = useState(LINES[0].id as string), [angle, setAngle] = useState("question"), [lang, setLang] = useState("en"), [plats, setPlats] = useState<PlatformId[]>(["ig-feed", "wa-status", "linkedin"]), [photo, setPhoto] = useState(""), [layout, setLayout] = useState(""), [turn, setTurn] = useState({ words: 0, photo: 0 });
  const [busy, setBusy] = useState(false), [err, setErr] = useState(""), [out, setOut] = useState<{ pictures: Pic[]; notes: string[] } | null>(null), [copied, setCopied] = useState("");
  const mine = photos.filter((p) => p.line === line || p.line === "all");
  const make = async (t = turn, look = layout) => {
    setBusy(true); setErr(""); setTurn(t); setLayout(look);
    const r = await fetch("/api/content/quick", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ line, angle, lang, platforms: plats, assetId: photo || undefined, layout: look || undefined, ...t }) }).then((x) => x.json()).catch(() => ({ error: "The picture could not be made. Try again." }));
    setBusy(false); if (r.error) setErr(r.error); else setOut(r);
  };
  const flip = (id: PlatformId) => setPlats((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  return (
    <div>
      <form className="card form-grid" onSubmit={(e) => { e.preventDefault(); void make(); }}>
        <label><span>Product</span><select value={line} onChange={(e) => { setLine(e.target.value); setPhoto(""); }}>{LINES.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
        <label><span>Idea</span><select value={angle} onChange={(e) => setAngle(e.target.value)}>{ANGLES.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        <label><span>Language</span><select value={lang} onChange={(e) => setLang(e.target.value)}>{LANGS.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
        <fieldset className="wide"><legend>For</legend><div className="chips">{PICS.map((p) => <button type="button" key={p.id} className="chip" aria-pressed={plats.includes(p.id)} onClick={() => flip(p.id)}>{p.name}</button>)}</div></fieldset>
        <fieldset className="wide"><legend>Photo</legend><div className="thumbs"><button type="button" className="thumb auto" aria-pressed={!photo} onClick={() => setPhoto("")}>Choose for me</button>
          {mine.map((p) => <button type="button" key={p.id} className="thumb" aria-pressed={photo === p.id} title={p.original} onClick={() => setPhoto(p.id)}><img src={url(p.thumb ?? p.file)} alt={p.original} loading="lazy" /></button>)}</div>
          {!mine.length && <p className="mute">No photos for this product yet. Add some in the Library tab: the picture is only as good as the photo.</p>}</fieldset>
        <button className="btn" disabled={busy || !plats.length}>{busy ? "Making…" : "Make the pictures"}</button>
      </form>
      {err && <p className="bad" role="alert">{err}</p>}
      {out && <>
        <div className="row" style={{ margin: "14px 0" }}><button className="btn alt" disabled={busy} onClick={() => void make({ ...turn, words: turn.words + 1 })}>Other words</button><button className="btn alt" disabled={busy} onClick={() => void make({ ...turn, photo: turn.photo + 1 })}>Other photo</button>
          {([["photo", "Full photo"], ["panel", "Words on top"], ["paper", "Spec sheet"]] as const).map(([id, n]) => <button key={id} className="chip" aria-pressed={layout === id} disabled={busy} onClick={() => void make(turn, layout === id ? "" : id)}>{n}</button>)}</div>
        <div className="media-grid" aria-busy={busy}>{out.pictures.map((p) => <figure key={p.platform} className="media-card">{p.error ? <p className="bad">{p.name}: {p.error}</p> : <img src={url(p.file)} width={p.w} height={p.h} alt={p.name} />}
          <figcaption><b>{p.name}</b> <span className="mute">{p.w} × {p.h}</span><div className="row"><a className="btn sm" href={url(p.file, `KrakaCoal_${line}_${p.platform}.jpg`)}>Download</a>{p.caption && <button className="btn sm alt" onClick={() => { void navigator.clipboard?.writeText(p.caption); setCopied(p.platform); }}>{copied === p.platform ? "Copied" : "Copy caption"}</button>}</div></figcaption></figure>)}</div>
        {out.notes.length > 0 && <details><summary>{out.notes.length} note(s) from the check</summary><ul>{out.notes.map((n) => <li key={n}>{n}</li>)}</ul></details>}
      </>}
    </div>
  );
}
