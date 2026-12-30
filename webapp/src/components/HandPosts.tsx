"use client";
/** For you to post: the finished files and captions of the channels KCMAS does not upload to. One card per post: share or download, copy the caption, tick it off. */
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { OPEN, type HandPost } from "@/lib/content/byhand";
import { Caption, type Words } from "./ContentDayView";
import { PLATFORMS } from "@/lib/agents/content";
import { send } from "./Actions";
import { toast } from "./Shell";

const url = (p: string, download?: string) => `/api/content/file?p=${encodeURIComponent(p)}${download ? `&download=${encodeURIComponent(download)}` : ""}`;
const nameOf = (x: HandPost) => `KrakaCoal_${x.platform}_${x.date}_${x.slot}.${x.file.split(".").pop()}`;

function Card({ x, captions, busy, tick, retry, save }: { retry: () => void; save: (text: string) => Promise<boolean>; x: HandPost; captions: Words[]; busy: boolean; tick: (on: boolean) => void }) {
  const file = useRef<File | null>(null), [state, setState] = useState<"" | "load" | "ready">(""), open = OPEN[x.platform], [touch, setTouch] = useState(false);
  useEffect(() => setTouch(!!navigator.canShare && matchMedia("(pointer: coarse)").matches), []);          // known only in the browser: phones and tablets get the share window
  // a phone allows the share window only right after a tap: a large video is loaded with the first tap and shared with the second
  const share = async () => {
    if (captions[0]) void navigator.clipboard?.writeText(captions[0].text).catch(() => undefined);
    try {
      if (!file.current) { setState("load"); const r = await fetch(url(x.file)); if (!r.ok) throw new Error("The file could not be loaded"); const b = await r.blob(); file.current = new File([b], nameOf(x), { type: b.type || (x.kind === "video" ? "video/mp4" : "image/jpeg") }); }
      if (!navigator.canShare({ files: [file.current] })) throw new Error("This phone cannot share the file. Use Download."); await navigator.share({ files: [file.current] }); setState("ready"); if (captions[0]) toast("The caption is copied: paste it in the app");
    } catch (e) { const n = (e as Error).name; if (n === "NotAllowedError") { setState("ready"); return; } setState(file.current ? "ready" : ""); if (n !== "AbortError") toast((e as Error).message, "bad"); }
  };
  return <article className="media-card" id={`${x.dayId}-${x.platform}`} style={x.done ? { opacity: 0.6 } : undefined}>
    {x.kind === "video" ? <video src={url(x.file)} poster={x.thumb ? url(x.thumb) : undefined} controls playsInline preload="none" style={{ aspectRatio: `${x.w}/${x.h}` }} /> : <a href={url(x.file)} target="_blank" rel="noreferrer" title="Open in full size"><img src={url(x.file)} alt={x.name} loading="lazy" style={{ aspectRatio: `${x.w}/${x.h}` }} /></a>}
    <div className="in"><div className="row" style={{ margin: 0, justifyContent: "space-between" }}><b>{x.name}</b><span className={`tag ${x.done ? "ok" : x.due ? "fire" : ""}`}>{x.done ? "Posted" : x.due ? "Post now" : `At ${x.time}`}</span></div>
      <p className="mute small" style={{ margin: "2px 0 0" }}>{x.title}</p>{x.why && <p className="warn small" style={{ margin: "4px 0 0" }}>KCMAS could not upload it: {x.why}</p>}
      <div className="row" style={{ margin: "10px 0 0", gap: 8 }}>{touch && <button className="btn sm go" disabled={state === "load"} onClick={() => void share()}>{state === "load" ? "Loading…" : state === "ready" ? "Share now" : "Share"}</button>}<a className={`btn sm ${touch ? "alt" : "go"}`} href={url(x.file, nameOf(x))}>Download</a>{open && <a className="btn sm alt" href={open[1]} target="_blank" rel="noreferrer">Open {open[0]}</a>}</div>
      <Caption key={captions[0]?.text} list={captions} max={PLATFORMS.find((p) => p.id === x.platform)?.maxCaption} own={x.own} save={save} />
      <div className="row" style={{ margin: "10px 0 0" }}>{x.again && <button className="btn sm go" disabled={busy} onClick={retry}>Let KCMAS try again</button>}<button className="btn sm alt" disabled={busy} onClick={() => tick(!x.done)}>{x.done ? "Not posted yet" : "I posted it"}</button></div></div>
  </article>;
}

export function HandPosts({ list, captions, waiting }: { list: HandPost[]; captions: Record<string, Words[]>; waiting?: string }) {
  const r = useRouter(), [busy, setBusy] = useState(false), open = list.filter((x) => !x.done), done = list.filter((x) => x.done);
  const tick = async (x: HandPost, on: boolean) => { setBusy(true); const j = await send("/api/content/day", { action: "posted", date: x.date, slot: x.slot, platform: x.platform, on }); setBusy(false); if (j) { toast(on ? `${x.name}: done` : `${x.name}: open again`); r.refresh(); } };
  const retry = async (x: HandPost) => { setBusy(true); const j = await send("/api/content/day", { action: "again", date: x.date, slot: x.slot, platform: x.platform }); setBusy(false); if (j) { toast(j.message ?? "KCMAS tries again"); r.refresh(); } };
  const save = async (x: HandPost, text: string) => { const j = await send("/api/content/day", { action: "words", date: x.date, slot: x.slot, platform: x.platform, text }); if (j) { toast(j.message); r.refresh(); } return !!j; };
  const grid = (l: HandPost[]) => <div className="media-grid">{l.map((x) => <Card key={`${x.dayId}${x.platform}`} x={x} captions={captions[`${x.dayId}:${x.platform}`] ?? []} busy={busy} tick={(on) => void tick(x, on)} retry={() => void retry(x)} save={(t) => save(x, t)} />)}</div>;
  if (!list.length) return <div className="empty"><b>Nothing for you to post</b>{waiting ?? "What KCMAS uploads by itself is not listed here."}</div>;
  return <div>
    <div className="row" style={{ marginTop: 0 }}>{open.length > 0 && <a className="btn go" href="/api/content/zip?hand=1">Download all {open.length} with captions</a>}<span className="mute">{open.length ? "You may post earlier than the time shown. The times fit buyers in the Gulf and Europe." : "All done for now."}</span></div>
    {grid(open)}
    {done.length > 0 && <details className="more"><summary>Posted today ({done.length})</summary>{grid(done)}</details>}
  </div>;
}
