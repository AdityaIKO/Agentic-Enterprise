"use client";
/** Finished posts of yesterday that never got an OK. They are shown on the Content page until the owner decides: post them today, or leave them. */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { send } from "./Actions";
import { toast } from "./Shell";

export interface Waiting { date: string; slot: number; title: string; file?: string; thumb?: string; kind?: string }
const src = (p: string) => `/api/content/file?p=${encodeURIComponent(p)}`;
export function Yesterday({ list }: { list: Waiting[] }) {
  const r = useRouter(), [busy, setBusy] = useState(false); if (!list.length) return null;
  const go = async (w: Waiting[], action: "approve" | "skip") => { setBusy(true); let said = ""; for (const x of w) { const j = await send("/api/content/day", { action, date: x.date, slot: x.slot }); if (!j) break; said = j.message; } setBusy(false); if (said) toast(said); r.refresh(); };
  return <section className="card pending" aria-label="Posts of yesterday"><b>{list.length === 1 ? "A post of yesterday still waits for your OK" : `${list.length} posts of yesterday still wait for your OK`}</b><p className="mute" style={{ margin: "4px 0 12px" }}>After your OK they go out today, one after the other, next to today&apos;s posts.</p>
    <div className="media-grid">{list.map((x) => <article className="media-card" key={x.slot}>{x.file && (x.kind === "video" ? <video src={src(x.file)} poster={x.thumb ? src(x.thumb) : undefined} controls playsInline preload="none" style={{ aspectRatio: "9/16" }} /> : <img src={src(x.file)} alt={x.title} />)}<div className="in"><b>Post {x.slot}: {x.title}</b><div className="row" style={{ marginBottom: 0 }}><button className="btn sm go" disabled={busy} onClick={() => void go([x], "approve")}>OK, post it today</button><button className="btn sm alt" disabled={busy} onClick={() => void go([x], "skip")}>Do not post it</button></div></div></article>)}</div>
    {list.length > 1 && <div className="row" style={{ marginBottom: 0 }}><button className="btn go" disabled={busy} onClick={() => void go(list, "approve")}>OK, post all {list.length} today</button></div>}
  </section>;
}
