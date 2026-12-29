"use client";
/** The frame around every page: side menu, quick search (Ctrl K or ⌘K), light and dark, the phone bar, and short messages after an action. */
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { NAV, PHONE_BAR, type Badges } from "@/lib/nav";
import type { Hit } from "@/lib/find";
import { Icon } from "./Icon";

/** A short message in the corner, from anywhere: toast("Saved"). */
export const toast = (text: string, kind: "ok" | "bad" = "ok") => { if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("kcmas:toast", { detail: { text, kind } })); };
const ALL = NAV.flatMap((g) => g.items), WAYS: { name: string; href: string; icon: string; words: string }[] = [{ name: "Add an inquiry", href: "/inquiries#new", icon: "plus", words: "new rfq message buyer paste" }, { name: "Make a picture now", href: "/content?tab=quick", icon: "image", words: "post photo instagram" }, { name: "Add photos or clips", href: "/content?tab=library", icon: "film", words: "upload footage library" }, { name: "Add a freight quote", href: "/freight", icon: "ship", words: "forwarder rate" }, { name: "Import leads", href: "/leads#import", icon: "radar", words: "csv navigator" }];
const here = (path: string, href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`));

function Palette({ close }: { close: () => void }) {
  const [q, setQ] = useState(""), [hits, setHits] = useState<Hit[]>([]), [on, setOn] = useState(0), r = useRouter(), box = useRef<HTMLDivElement>(null), t = q.trim().toLowerCase(), match = (x: { name: string; words: string }) => !t || t.split(/\s+/).every((w) => `${x.name} ${x.words}`.toLowerCase().includes(w));
  useEffect(() => { if (t.length < 2) { setHits([]); return; } let live = true; const w = setTimeout(() => fetch(`/api/find?q=${encodeURIComponent(t)}`).then((x) => (x.ok ? x.json() : { hits: [] })).then((j) => { if (live) setHits(j.hits); }).catch(() => undefined), 120); return () => { live = false; clearTimeout(w); }; }, [t]);
  const ways = WAYS.filter(match).slice(0, t ? 3 : 5), pages = ALL.filter(match).slice(0, t ? 5 : 20), list = [...hits.map((h) => ({ href: h.href, icon: "arrow", name: h.title, note: `${h.kind}${h.note ? `: ${h.note}` : ""}`, g: "Records" })), ...ways.map((w) => ({ ...w, note: "", g: "Do" })), ...pages.map((p) => ({ ...p, note: "", g: "Go to" })), ...(t.length > 6 ? [{ href: `/?ask=${encodeURIComponent(q.trim())}#ask`, icon: "help", name: `Ask the team: "${q.trim()}"`, note: "", g: "Ask" }] : [])];
  useEffect(() => { setOn(0); }, [t, hits.length]); useEffect(() => { box.current?.querySelector("[data-on=true]")?.scrollIntoView({ block: "nearest" }); }, [on]);
  const go = (href: string) => { close(); r.push(href); };
  return (
    <div className="veil" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="pal" role="dialog" aria-label="Quick search" aria-modal="true" ref={box}>
        <div><Icon name="search" /><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buyer, order, page or question" aria-label="Quick search" role="combobox" aria-expanded="true" aria-controls="pal-list" aria-activedescendant={list[on] ? `pal-${on}` : undefined}
          onKeyDown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); setOn((x) => Math.min(list.length - 1, x + 1)); } else if (e.key === "ArrowUp") { e.preventDefault(); setOn((x) => Math.max(0, x - 1)); } else if (e.key === "Enter" && list[on]) { e.preventDefault(); go(list[on].href); } else if (e.key === "Escape") close(); }} /><button className="icon-btn" style={{ border: 0, background: "none" }} aria-label="Close" onClick={close}><Icon name="close" /></button></div>
        <ul id="pal-list" role="listbox">{list.map((x, i) => [i === 0 || list[i - 1].g !== x.g ? <li key={`g-${x.g}`} className="t" role="presentation">{x.g}</li> : null, <li key={`${x.href}-${i}`} id={`pal-${i}`} role="option" aria-selected={i === on}><a href={x.href} data-on={i === on} onMouseMove={() => setOn(i)} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); go(x.href); }}><Icon name={x.icon} size={18} /><span>{x.name}</span>{x.note && <small>{x.note}</small>}</a></li>])}
          {!list.length && <li className="t">Nothing found. Try a name, a country or an order number.</li>}</ul>
      </div>
    </div>
  );
}
function Toasts() {
  const [l, setL] = useState<{ id: number; text: string; kind: string }[]>([]);
  useEffect(() => { const f = (e: Event) => { const d = (e as CustomEvent).detail, id = Date.now() + Math.random(); setL((x) => [...x.slice(-2), { id, ...d }]); setTimeout(() => setL((x) => x.filter((y) => y.id !== id)), d.kind === "bad" ? 9000 : 4200); }; window.addEventListener("kcmas:toast", f); return () => window.removeEventListener("kcmas:toast", f); }, []);
  return <div className="toasts" role="status" aria-live="polite">{l.map((x) => <div key={x.id} className={`toast ${x.kind}`}><Icon name={x.kind === "bad" ? "help" : "check"} size={19} /><span>{x.text}</span></div>)}</div>;
}
export function Shell({ children, badges, who }: { children: ReactNode; badges: Badges; who: ReactNode }) {
  const path = usePathname(), [open, setOpen] = useState(false), [pal, setPal] = useState(false), [lift, setLift] = useState(false), [mac, setMac] = useState(false), side = useRef<HTMLElement>(null), shut = useCallback(() => setPal(false), []);
  useEffect(() => { setMac(/Mac|iPhone|iPad/.test(navigator.platform)); const key = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPal((x) => !x); } else if (e.key === "Escape") setOpen(false); }, roll = () => setLift(scrollY > 6); addEventListener("keydown", key); addEventListener("scroll", roll, { passive: true }); return () => { removeEventListener("keydown", key); removeEventListener("scroll", roll); }; }, []);
  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => { if (open) side.current?.querySelector<HTMLElement>("a")?.focus(); }, [open]);
  const theme = () => { const d = document.documentElement, dark = d.dataset.theme ? d.dataset.theme === "dark" : matchMedia("(prefers-color-scheme:dark)").matches, next = dark ? "light" : "dark"; d.dataset.theme = next; try { localStorage.setItem("kcmas.theme", next); } catch { /* private window */ } };
  const count = (b?: keyof Badges) => { const n = b ? badges[b] : 0; return n ? <span className={`count${b === "decide" || b === "waiting" || b === "chats" ? "" : " calm"}`}>{n > 99 ? "99+" : n}</span> : null; };
  return (
    <div className="shell">
      <a className="hide" href="#main">Skip the menu</a>
      <aside className={`side${open ? " open" : ""}`} ref={side} id="menu" aria-label="Menu">
        <Link className="brand" href="/"><img src="/brand/icon.png" alt="" /><span><b>KRAKA<i>COAL</i></b><small>Operations</small></span></Link>
        {NAV.map((g) => <div key={g.group || "top"}>{g.group && <div className="grp">{g.group}</div>}<nav aria-label={g.group || "Start"}>{g.items.map((i) => <Link key={i.href} href={i.href} aria-current={here(path, i.href) ? "page" : undefined}><Icon name={i.icon} size={19} /><span>{i.name}</span>{count(i.badge)}</Link>)}</nav></div>)}
        {who}
      </aside>
      {open && <button className="hide" onClick={() => setOpen(false)}>Close the menu</button>}
      <div onClick={() => open && setOpen(false)}>
        <div className={`top${lift ? " lift" : ""}`}>
          <button className="find" onClick={() => setPal(true)}><Icon name="search" size={18} /><span>Find a buyer, order or page</span><kbd>{mac ? "⌘ K" : "Ctrl K"}</kbd></button>
          <Link className="btn new" href="/inquiries#new"><Icon name="plus" size={18} /><span>New inquiry</span></Link>
          <button className="icon-btn" onClick={theme} aria-label="Light or dark" title="Light or dark"><Icon name="moon" size={19} /></button>
        </div>
        <main id="main">{children}</main>
      </div>
      <nav className="phone-bar" aria-label="Main">{PHONE_BAR.map((h) => { const i = ALL.find((x) => x.href === h)!; return <Link key={h} href={h} aria-current={here(path, h) ? "page" : undefined}><Icon name={i.icon} size={22} />{i.name.replace(" studio", "")}{count(i.badge)}</Link>; })}<button onClick={(e) => { e.stopPropagation(); setOpen(!open); }} aria-expanded={open} aria-controls="menu"><Icon name={open ? "close" : "menu"} size={22} />Menu</button></nav>
      {pal && <Palette close={shut} />}<Toasts />
    </div>
  );
}
