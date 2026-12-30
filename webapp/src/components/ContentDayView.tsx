"use client";
/** Today's content: each post of the day with its idea, the team's work, the final edit for every platform, your decision, and where it went. */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PLATFORMS, LANGS } from "@/lib/agents/content";
import { LINES } from "@/lib/content/lines";
import { ANGLES } from "@/lib/content/plan";
import { SHOT_TYPES, type ContentDay, type Render, type Review } from "@/lib/content/types";
import { NET, NET_NAME, NOBODY, type Connected } from "@/lib/content/channels";
import type { AutoHelp } from "@/lib/content/autohelp";
import { AutoBox } from "./AutoBox";
import { send } from "./Actions";
import { toast } from "./Shell";
import { Steps } from "./ui";

/** Upload of the owner's CapCut export for one platform, before the OK. The server measures and checks it. */
function Polish({ day, platform, done }: { day: ContentDay; platform: string; done: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  return <label className="btn sm alt" style={{ cursor: "pointer" }} title="An MP4 exported from CapCut; the agents check length, size, shape, loudness and black frames">
    {busy ? "Checking…" : "Replace with my version"}
    <input type="file" accept="video/mp4,.mp4,.m4v" style={{ display: "none" }} disabled={busy} onChange={async (e) => {
      const f = e.target.files?.[0]; if (!f) return; setBusy(true); const fd = new FormData(); fd.append("file", f); fd.append("date", day.date); fd.append("slot", String(day.slot ?? 1)); fd.append("platform", platform);
      const j = await fetch("/api/content/polish", { method: "POST", body: fd }).then((x) => x.json()).catch(() => ({ error: "Upload failed" })); setBusy(false); e.target.value = "";
      done(j.ok ? `Polished file accepted for ${pname(platform)}.${j.notes?.length ? ` Note: ${j.notes.join("; ")}.` : ""} Text and effects added in CapCut were not reviewed by the agents.` : `Not used: ${j.error}`);
    }} /></label>;
}

const file = (p: string, download?: string) => `/api/content/file?p=${encodeURIComponent(p)}${download ? `&download=${encodeURIComponent(download)}` : ""}`;
const pname = (id: string) => PLATFORMS.find((p) => p.id === id)?.name ?? id;
const STATUS: Record<string, string> = { brief: "Idea ready", editing: "Editing", "in-review": "In review", "awaiting-owner": "Waiting for your OK", approved: "Approved", changes: "Re-editing after your changes", skipped: "Skipped", done: "Finished", failed: "Editing failed" };

function Media({ r }: { r: Render }) {
  if (r.error || !r.file) return <p className="bad" style={{ padding: 14, margin: 0 }}>This one could not be made.<small className="mute" style={{ display: "block", marginTop: 8 }}>{(r.error ?? "").replace(/^ffmpeg failed: /, "The video program says: ")}</small></p>;
  return r.kind === "video" ? <video src={file(r.file)} poster={r.thumb ? file(r.thumb) : undefined} controls playsInline preload="none" style={{ aspectRatio: `${r.plan.w}/${r.plan.h}` }} /> : <a href={file(r.file)} target="_blank" rel="noreferrer" title="Open in full size"><img src={file(r.file)} alt={pname(r.platform)} style={{ aspectRatio: `${r.plan.w}/${r.plan.h}` }} /></a>;
}
function Notes({ reviews, platform }: { reviews: Review[]; platform?: string }) {
  const l = reviews.flatMap((r) => r.checks.filter((c) => !c.ok && (!platform || !c.id.includes(":") || c.id.startsWith(`${platform}:`))).map((c) => ({ ...c, role: r.role })));
  return l.length ? <ul className="tight small">{l.map((c, i) => <li key={i} className={c.level === "fail" ? "bad" : "mute"}>{c.level === "fail" ? "Must be fixed: " : ""}{c.note}</li>)}</ul> : <p className="mute small" style={{ margin: 0 }}>Nothing to note.</p>;
}
/** The caption of one post, one language at a time, ready to copy. */
export function Caption({ list }: { list: { lang: string; text: string }[] }) {
  const [i, setI] = useState(0), c = list[Math.min(i, list.length - 1)]; if (!c) return <p className="mute small" style={{ margin: "8px 0 0" }}>The words are on the picture; there is no caption here.</p>;
  return <div style={{ marginTop: 10 }}>{list.length > 1 && <div className="chips" role="group" aria-label="Language of the caption">{list.map((x, k) => <button key={x.lang} className="chip" style={{ minHeight: 30, padding: "0 10px", fontSize: 13 }} aria-pressed={k === i} onClick={() => setI(k)}>{x.lang.replace(/ \(.*/, "")}</button>)}</div>}<pre className="small" dir={LANGS.find((l) => l.name === c.lang)?.rtl ? "rtl" : "ltr"} style={{ maxHeight: 210, overflow: "auto", unicodeBidi: "plaintext" /* each line in its own direction: Arabic from the right */ }}>{c.text}</pre><button className="btn sm alt" onClick={() => { void navigator.clipboard?.writeText(c.text).then(() => toast("Caption copied")); }}>Copy caption</button></div>;
}

const WAY = ["Idea", "Editing", "Your OK", "Going out", "Done"], WAY_AUTO = ["Idea", "Editing", "Checked", "Going out", "Done"], AT: Record<string, number> = { brief: 0, failed: 0, skipped: 0, editing: 1, changes: 1, "in-review": 1, "awaiting-owner": 2, approved: 3, done: 5 };
const QUICK: [string, string][] = [["Other words", "other words"], ["Other photo", "another photo"], ["Other opening", "different opening"], ["Shorter", "shorter"], ["Slower", "slower"], ["Brighter", "brighter"], ["Bigger text", "bigger text"]];

/** Which posts go out by themselves after the OK and which the owner posts. */
function WhereItGoes({ day, ways, connected, autopilot }: { day: ContentDay; ways: Record<string, "auto" | "could" | "hand">; connected: Connected; autopilot: boolean }) {
  const off = [...new Set(day.platforms.filter((p) => ways[p.platform] === "could").map((p) => NET[p.platform]!))], missing = off.filter((n) => !connected[n]);
  const of = (w: string) => day.platforms.filter((p) => ways[p.platform] === w).map((p) => `${pname(p.platform)} ${p.time}${day.packaged[p.platform] ? " (sent)" : ""}`).join(", "), auto = of("auto"), could = of("could"), hand = of("hand");
  return <ul className="tight">{auto && <li><b>KCMAS posts these by itself{autopilot ? "" : " after your OK"}:</b> {auto}.</li>}{could && <li><b>These can go out by themselves{missing.length ? `, once connected (${missing.map((n) => NET_NAME[n]).join(", ")})` : ""}:</b> {could}. <a href="/content?tab=post">What is missing, and how to switch it on</a></li>}{hand && <li><b>You post these by hand:</b> {hand}. The finished file and the caption are ready to copy.</li>}</ul>;
}

/** The switch for posting without asking, with what it does and what it needs. */
export function Autopilot({ on, connected, busy, set }: { on: boolean; connected: Connected; busy: boolean; set: (on: boolean) => void }) {
  const nets = ["meta", "linkedin", "youtube"] as const, yes = nets.filter((n) => connected[n]).map((n) => NET_NAME[n]), no = nets.filter((n) => !connected[n]).map((n) => NET_NAME[n]);
  return <div className="card"><label className="switch"><span>Autopilot: post every day without asking me<small>{on ? "On. What passes every required check goes out at its time. What fails one waits here for you." : "Off. Every post waits for your OK."}</small></span><input type="checkbox" role="switch" checked={on} disabled={busy} onChange={(e) => set(e.target.checked)} /></label>
    <p className="mute small" style={{ margin: "10px 0 0" }}>{yes.length ? `Uploaded by KCMAS: ${yes.join(", ")}. ` : "Nothing is connected yet. "}You post by hand: {[...no, "TikTok", "WhatsApp status"].join(", ")}. The finished files and captions are under <a href="/content?tab=post">For you to post</a>.</p></div>;
}

export function ContentDayView({ day, slot = 1, posts = [], autopilot = false, linkedinDays, ways, who = {}, help = [], more = false, connected = NOBODY, failed, captions, job, footage, again = [], covers }: { covers?: { net: string; left: number; days: number } | null; again?: string[] /* did not go out, KCMAS may send it again */; day: ContentDay | null; slot?: number; posts?: { slot: number; title?: string; status?: string }[]; autopilot?: boolean; linkedinDays?: number | null; ways: Record<string, "auto" | "could" | "hand">; who?: Record<string, { text: string; fix?: boolean; hand?: boolean /* the owner posts it, and it is ready */; done?: string }>; more?: boolean; help?: AutoHelp[]; connected?: Connected; failed?: string; captions: Record<string, { lang: string; text: string }[]>; job: boolean; footage?: string }) {
  const r = useRouter(), [busy, setBusy] = useState(false), [text, setText] = useState(""), [line, setLine] = useState(day?.line ?? ""), [angle, setAngle] = useState(""), [add, setAdd] = useState(false), [line2, setLine2] = useState(""), [angle2, setAngle2] = useState(""), live = day?.status === "editing" || day?.status === "changes" || job, sending = Object.values(day?.published ?? {}).some((o) => o?.sending);
  useEffect(() => { if (!live && !sending) return; const t = setInterval(() => r.refresh(), 5000); return () => clearInterval(t); }, [live, sending, r]);
  const post = async (body: Record<string, unknown>) => { setBusy(true); const j = await send("/api/content/day", { slot, ...body }); setBusy(false); if (j) { if (j.ok === false) toast(j.error, "bad"); else if (j.message) toast(j.message); r.refresh(); } return !!j; };
  const change = async (t: string) => { if (await post({ action: "changes", text: t })) setText(""); };
  const pilot = async (on: boolean) => { setBusy(true); const j = await send("/api/content/settings", { standingOk: on }, "PATCH"); setBusy(false); if (j) { toast(on ? "Autopilot is on" : "Autopilot is off: every post waits for your OK"); r.refresh(); } };
  const extra = async () => { setBusy(true); const j = await send("/api/content/day", { action: "extra", line: line2 || undefined, angle: angle2 || undefined }); setBusy(false); if (j) { toast(j.message); setAdd(false); r.push(`/content?post=${j.slot}`); r.refresh(); } };
  const tick = async (platform: string, on: boolean) => { if (await post({ action: "posted", platform, on })) toast(`${pname(platform as never)}: ${on ? "posted by you" : "open again"}`); };
  const head = <><Autopilot on={autopilot} connected={connected} busy={busy} set={(on) => void pilot(on)} />
    {help.some((h) => h.net === "meta" && h.state !== "on") && <AutoBox list={help.filter((h) => h.net === "meta")} />}
    {covers && covers.days < 4 && <p className="warn">{covers.left === 0 ? `No new picture is left for ${covers.net}` : `Only ${covers.left} photos and clips have not opened a post on ${covers.net} yet, enough for ${covers.days < 1 ? "less than a day" : covers.days === 1 ? "one day" : `${covers.days} days`}`}. No picture opens two posts on the same social media, so KCMAS holds posts back when there is nothing new. <a href="/content?tab=library">Add new ones</a>.</p>}
    {typeof linkedinDays === "number" && linkedinDays <= 7 && <p className="warn">The LinkedIn permission {linkedinDays < 0 ? "has ended" : `ends in ${linkedinDays} day${linkedinDays === 1 ? "" : "s"}`}. Run <code>npm run linkedin:setup</code> in the webapp folder.</p>}
    {(posts.length > 1 || more) && <nav className="chips" aria-label="Posts of today" style={{ margin: "0 0 14px" }}>{posts.map((p) => <a key={p.slot} className="chip" href={`/content?post=${p.slot}`} aria-current={p.slot === slot ? "page" : undefined}>Post {p.slot}{p.status ? `: ${(STATUS[p.status] ?? p.status).toLowerCase()}` : ""}</a>)}{more && <button type="button" className="chip" aria-expanded={add} onClick={() => setAdd(!add)}>+ One more post today</button>}</nav>}
    {add && more && <div className="card pending"><b>One more post today</b><p className="mute" style={{ margin: "4px 0 0" }}>It gets its own idea and its own photos, and goes to the same places, from about half an hour from now and at least 90 minutes away from your other posts there. {autopilot ? "The autopilot is on: it goes out by itself when it passes the checks." : "It waits for your OK like the others."}</p>
      <div className="row"><select value={line2} onChange={(e) => setLine2(e.target.value)} aria-label="Product of the extra post"><option value="">Any product</option>{LINES.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select><select value={angle2} onChange={(e) => setAngle2(e.target.value)} aria-label="Idea of the extra post"><option value="">Any idea</option>{ANGLES.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select><button className="btn go" disabled={busy} onClick={() => void extra()}>Make it</button></div></div>}</>;
  if (!day) return <div>{head}<div className="empty"><b>No idea for today yet</b>It comes by itself at the time in the schedule. Or start now.<div className="row"><button className="btn go" disabled={busy} onClick={() => post({ action: "brief" })}>{posts.length > 1 ? "Make this idea" : "Make the idea"}</button></div></div></div>;

  const final = day.versions.find((v) => v.id === day.chosen), cuts = day.versions.filter((v) => !v.id.endsWith("F")), idea = ANGLES.find((a) => a.id === day.angle), short = day.needs.filter((n) => n.have < n.min), wait = day.status === "awaiting-owner", broken = final?.renders.filter((r) => r.error || !r.file) ?? [];
  return (
    <div>{head}
      <div className="card">
        <Steps all={day.auto || (autopilot && day.status !== "awaiting-owner") ? WAY_AUTO : WAY} now={AT[day.status] ?? 0} />
        <div className="row" style={{ justifyContent: "space-between", margin: "20px 0 0" }}><div><b style={{ fontSize: 20 }}>{LINES.find((l) => l.id === day.line)?.name}: {idea?.name.toLowerCase()}</b><div className="mute">{idea?.what}</div></div>
          <div className="row" style={{ margin: 0 }}>{day.test && <span className="tag high">test footage</span>}{live ? <span className="tag medium">Editing, this page updates by itself</span> : <span className={`tag ${wait ? "fire" : day.status === "failed" ? "high" : ["approved", "done"].includes(day.status) ? "ok" : ""}`}>{STATUS[day.status] ?? day.status}</span>}</div></div>
        {short.length > 0 && !final && <p className="warn" style={{ margin: "14px 0 0" }}>It would be better with more footage: {short.map((n) => `${n.min - n.have} more of "${SHOT_TYPES.find((x) => x.id === n.shot)?.name.toLowerCase() ?? n.shot}"`).join(", ")}. <a href="/content?tab=library">Add photos or clips</a></p>}
        {!!day.recuts && live && <p className="mute" style={{ margin: "14px 0 0" }}>The opening picture was on this social media before. KCMAS makes what is not out yet again with another one.</p>}
        {failed && !live && <p className="warn" style={{ margin: "14px 0 0" }}><b>The last try did not work.</b> {failed} Nothing was lost: press Try again.</p>}
        {["brief", "failed", "skipped"].includes(day.status) && <div className="row" style={{ marginTop: 16 }}>
          <button className="btn go" disabled={busy || job} onClick={() => post({ action: "edit" })}>{day.status === "failed" ? "Try again" : "Start editing"}</button>
          <select value={line} onChange={(e) => setLine(e.target.value)} aria-label="Product">{LINES.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
          <select value={angle} onChange={(e) => setAngle(e.target.value)} aria-label="Idea"><option value="">Any idea</option>{ANGLES.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
          <button className="btn alt" disabled={busy} onClick={() => post({ action: "brief", line, angle })}>Change the idea</button>
          {day.status === "brief" && <button className="btn alt" disabled={busy} onClick={() => post({ action: "skip" })}>Skip today</button>}</div>}
        <details className="more" style={{ marginBottom: 0 }}><summary>Why this idea, and where it goes</summary><ul className="tight">{day.why.map((w, i) => <li key={i}>{w}</li>)}</ul><p style={{ margin: "14px 0 6px", fontWeight: 600 }}>Where it goes</p><WhereItGoes day={day} ways={ways} connected={connected} autopilot={autopilot} /><p className="mute">Captions with hashtags in {day.langs.map((l) => LANGS.find((x) => x.id === l)?.name ?? l).join(", ")}. Posts that KCMAS sends use the first language. Facebook reels and stories use the same file as Instagram. Stories and WhatsApp status have their words on the picture, without a caption.</p><p className="mute" style={{ whiteSpace: "pre-line" }}>{day.footage ? <>Footage you chose: {footage}</> : "The editor chose the footage."} <a href="/content?tab=library">Choose it yourself</a></p></details>
      </div>

      {final && <>
        {wait && <div className="card pending">
          <div className="row" style={{ marginTop: 0 }}><button className="btn go" disabled={busy} onClick={() => post({ action: "approve" })}>OK to post</button><button className="btn alt" disabled={busy} onClick={() => post({ action: "skip" })}>Skip today</button><span className="mute">Nothing goes out before your OK. A post whose time has passed goes out right after it.</span></div>
          <p style={{ margin: "16px 0 8px", fontWeight: 600 }}>Not quite? One click makes a new version.</p>
          <div className="chips">{QUICK.map(([n, t]) => <button key={t} className="chip" disabled={busy} onClick={() => change(t)}>{n}</button>)}</div>
          <form className="row" onSubmit={(e) => { e.preventDefault(); if (text.trim().length > 2) void change(text); }}><input style={{ flex: 1, minWidth: 220 }} value={text} onChange={(e) => setText(e.target.value)} aria-label="Another change" placeholder="Or say it in your words, English or Indonesian" /><button className="btn alt" disabled={busy || text.trim().length < 3}>Change it</button></form>
        </div>}
        {["approved", "done"].includes(day.status) && <div className="row"><a className="btn go" href={`/api/content/zip?date=${day.date}&slot=${slot}`}>Download everything</a>{day.status === "approved" && <><button className="btn alt" disabled={busy} onClick={() => post({ action: "skip" })}>Stop this post</button><button className="btn alt" disabled={busy} onClick={() => change("another photo")}>Make it again with another photo</button></>}<span className="mute">All files and captions in one ZIP.</span></div>}
        {(() => { const own = day.platforms.filter((p) => ways[p.platform] === "auto" || day.published?.[p.platform]), up = own.filter((p) => { const o = day.published?.[p.platform]; return o && !o.error && !o.sending; }); return own.length > 0 && ["approved", "done"].includes(day.status) && <p style={{ margin: "16px 0 0" }}><b>Uploaded by KCMAS: {up.length} of {own.length}.</b>{up.length < own.length && <span className="mute"> The line under each post says what is happening. Two posts on one account go out at least 15 minutes apart.</span>}</p>; })()}
        {again.length > 1 && <div className="card pending"><b>{again.length} posts did not go out.</b> <span className="mute">If you have posted one of them yourself, press &ldquo;I posted it&rdquo; under it first.</span><div className="row" style={{ marginBottom: 0 }}><button className="btn go" disabled={busy} onClick={() => post({ action: "again" })}>Let KCMAS try all {again.length} again</button></div></div>}
        {(() => { const mine = day.platforms.filter((p) => who[p.platform]?.hand), open = mine.filter((p) => !who[p.platform].done); return mine.length > 0 && <p style={{ margin: "8px 0 0" }}><b>Posted by you: {mine.length - open.length} of {mine.length}.</b>{open.length > 0 && <span className="mute"> Still open: {open.map((p) => pname(p.platform)).join(", ")}. Press &ldquo;I posted it&rdquo; under a post when it is out. <a href="/content?tab=post">All files for you to post</a></span>}</p>; })()}
        {broken.length > 0 && ["awaiting-owner", "approved", "done"].includes(day.status) && <div className="card pending"><b>{broken.length === 1 ? "One file" : `${broken.length} files`} could not be made.</b> <span className="mute">{live ? "KCMAS is making them again now." : "The others are fine and stay as they are."}</span>{!live && <div className="row" style={{ marginBottom: 0 }}><button className="btn go" disabled={busy || job} onClick={() => post({ action: "remake" })}>{broken.length === 1 ? "Make it again" : "Make them again"}</button></div>}</div>}
        <div className="media-grid" style={{ marginTop: 18 }}>{final.renders.map((x) => (
          <article className="media-card" key={x.platform} id={x.platform} style={{ scrollMarginTop: 90 }}><Media r={x} />
            <div className="in"><div className="row" style={{ margin: 0, justifyContent: "space-between" }}><b>{pname(x.platform)}</b><span className="mute small">{day.platforms.find((p) => p.platform === x.platform)?.time}{x.measured?.duration ? `, ${Math.round(x.measured.duration)} s` : ""}</span></div>
              <p className="mute small" style={{ margin: "2px 0 0" }}>{who[x.platform]?.fix ? <a href="/content?tab=post">{who[x.platform].text}</a> : who[x.platform]?.text ?? "you post this one"}</p>
              {day.held?.[x.platform] && <div className="small" style={{ margin: "6px 0 0" }}><span className="warn">Held back: {day.held[x.platform]}</span><div className="row" style={{ marginTop: 6 }}><button className="btn sm alt" disabled={busy} onClick={() => post({ action: "release", platform: x.platform })}>Post it anyway</button></div></div>}
              {day.published?.[x.platform]?.sending ? <p className="small" style={{ margin: "4px 0 0" }}>On its way now.</p> : day.published?.[x.platform as never] && <p className="small" style={{ margin: "4px 0 0" }}>{day.published?.[x.platform]?.queued ? <span>Waiting for its turn. KCMAS sends it again by itself; two posts on one account go out 15 minutes apart.</span> : day.published?.[x.platform]?.offline && day.published[x.platform]!.retry ? <span className="warn">No connection to {pname(x.platform).split(" ")[0]} now. {day.published[x.platform]!.error} Your Wi-Fi may block it: try your phone&apos;s hotspot. KCMAS keeps trying every 10 minutes until midnight.</span> : (day.published as Record<string, { url?: string; error?: string }>)[x.platform].error ? <span className="warn">{day.published?.[x.platform]?.look ? "An error came back. KCMAS looks whether the post is there before it sends anything again: " : day.published?.[x.platform]?.retry ? "Not out yet, KCMAS tries again: " : "Could not be posted by itself: "}{(day.published as Record<string, { error?: string }>)[x.platform].error}</span> : <span><span className="ok" suppressHydrationWarning>Posted{day.published?.[x.platform]?.seen === "yes" ? `, and seen on the account at ${new Date(day.published[x.platform]!.seenAt!).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}` : ""}. </span>{(day.published as Record<string, { url?: string }>)[x.platform].url && <a href={(day.published as Record<string, { url?: string }>)[x.platform].url} target="_blank" rel="noreferrer">See it</a>}{/story/.test(x.platform) && <span className="mute"> A story is not in your profile grid: tap your profile picture in the app. It disappears after 24 hours.</span>}</span>}</p>}
              {who[x.platform]?.hand && <div className="row" style={{ margin: "8px 0 0", gap: 8 }}>{who[x.platform].done ? <><span className="tag ok">Posted by you</span><button className="btn sm alt" disabled={busy} onClick={() => void tick(x.platform, false)}>Not posted yet</button></> : <>{again.includes(x.platform) && <button className="btn sm go" disabled={busy} onClick={() => post({ action: "again", platform: x.platform })}>Let KCMAS try again</button>}<button className={`btn sm ${again.includes(x.platform) ? "alt" : "go"}`} disabled={busy} onClick={() => void tick(x.platform, true)}>I posted it</button></>}</div>}
              {x.polished && <p className="mute small" style={{ margin: "4px 0 0" }}>Finished in CapCut by {x.polished.by}.</p>}
              <Caption list={captions[x.platform] ?? []} />
              <details className="more small"><summary>More</summary><div className="row" style={{ marginTop: 6 }}>{x.file && <a className="btn sm alt" href={file(x.file, `KrakaCoal_${day.line}_${x.platform}_${day.date}.${x.file.split(".").pop()}`)}>Download</a>}{x.kind === "video" && x.file && wait && <><a className="btn sm alt" href={`/api/content/capcut?date=${day.date}&slot=${slot}&platform=${x.platform}`} title="Clean shots, music, captions, ending and a guide">CapCut pack</a><Polish day={day} platform={x.platform} done={(m) => { toast(m); r.refresh(); }} /></>}</div><Notes reviews={final.reviews} platform={x.platform} /></details></div>
          </article>))}</div>
      </>}

      {cuts.length > 0 && <details className="more"><summary>How the team got there ({cuts.length} {cuts.length === 1 ? "cut" : "cuts"} compared)</summary>
        <div className="media-grid" style={{ marginTop: 12 }}>{cuts.map((v) => <article key={v.id} className="media-card">{v.renders.filter((x) => x.kind === "video").slice(0, 1).map((x) => <Media key={x.platform} r={x} />)}<div className="in"><b>Version {v.variant}{v.round > 1 ? `, round ${v.round}` : ""}</b> <span className="mute">{v.score} points</span><Notes reviews={v.reviews} /></div></article>)}</div>
        <ul className="todo card" style={{ padding: "6px 16px" }}>{day.log.map((l, i) => <li key={i} style={{ padding: "8px 0" }}>{l.text}<small suppressHydrationWarning>{l.who}, {new Date(l.t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</small></li>)}</ul></details>}
    </div>
  );
}
