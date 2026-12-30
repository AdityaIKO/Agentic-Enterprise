"use client";
/** A table that can be searched and sorted, and turns into cards on a phone. The rows come from the server as they are; this only dresses them. */
import { useEffect, useRef, useState, type ReactNode } from "react";

/** The words of a row. Of a drop-down only what is chosen: every row holds the word "contacted" among its choices. */
const wordsOf = (r: HTMLTableRowElement) => { if (!r.querySelector("select")) return r.textContent ?? ""; const x = r.cloneNode(true) as HTMLElement, real = Array.from(r.querySelectorAll("select")); x.querySelectorAll("select").forEach((e, i) => e.replaceWith(` ${real[i].selectedOptions[0]?.textContent ?? ""} `)); return x.textContent ?? ""; };
const num = (t: string) => { const m = t.replace(/[, ]/g, "").match(/^[^\d-]*(-?\d+(?:\.\d+)?)/); return m ? +m[1] : NaN; };
export function Table({ children, find, sort = true }: { children: ReactNode; find?: string; sort?: boolean }) {
  const box = useRef<HTMLDivElement>(null), by = useRef<{ i: number; down: boolean } | null>(null), [q, setQ] = useState(""), [shown, setShown] = useState<{ n: number; of: number } | null>(null), ask = useRef("");
  const rows = () => Array.from(box.current?.querySelector("tbody")?.rows ?? []).filter((r) => r.cells.length > 1 || !r.cells[0]?.hasAttribute("colspan"));
  const dress = () => {
    const t = box.current?.querySelector("table"), head = t?.tHead?.rows[0]; if (!t || !head) return; const names = Array.from(head.cells), body = t.tBodies[0], list = rows();
    names.forEach((h) => { const on = sort && list.length > 2 && !!h.textContent?.trim(); if (on) { h.dataset.sort = "1"; h.tabIndex = 0; } });
    for (const r of list) Array.from(r.cells).forEach((c, i) => { const l = names[i]?.textContent?.trim(); if (i && l) c.dataset.l = l; });
    const s = by.current; if (s) { const val = (r: HTMLTableRowElement) => { const c = r.cells[s.i]; return c?.dataset.v ?? c?.querySelector("input")?.value ?? c?.textContent?.trim() ?? ""; }, want = [...list].sort((a, b) => { const x = val(a), y = val(b), m = num(x), n = num(y), d = !isNaN(m) && !isNaN(n) ? m - n : x.localeCompare(y); return s.down ? -d : d; }); if (want.some((r, i) => r !== list[i])) want.forEach((r) => body.appendChild(r)); names.forEach((h, i) => (i === s.i ? h.setAttribute("aria-sort", s.down ? "descending" : "ascending") : h.removeAttribute("aria-sort"))); }
    const words = ask.current.toLowerCase().split(/\s+/).filter(Boolean); let n = 0; for (const r of list) { const text = wordsOf(r).toLowerCase(), ok = words.every((w) => text.includes(w)); r.hidden = !ok; if (ok) n++; } setShown((p) => (p?.n === n && p.of === list.length ? p : { n, of: list.length }));
  };
  useEffect(() => { dress(); const b = box.current?.querySelector("tbody"); if (!b) return; const o = new MutationObserver(() => dress()); o.observe(b, { childList: true }); return () => o.disconnect(); });      // eslint-disable-line react-hooks/exhaustive-deps
  const click = (e: React.MouseEvent | React.KeyboardEvent) => { const h = (e.target as HTMLElement).closest<HTMLTableCellElement>("th[data-sort]"); if (!h || ("key" in e && e.key !== "Enter" && e.key !== " ")) return; e.preventDefault(); const i = h.cellIndex; by.current = { i, down: by.current?.i === i ? !by.current.down : h.classList.contains("num") }; dress(); };
  return (
    <div className="table" ref={box} onClick={click} onKeyDown={click}>
      {find && (shown?.of ?? 0) > 5 && <div className="table-tools"><input type="search" value={q} placeholder={`Search ${find}`} aria-label={`Search ${find}`} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => { setQ(e.target.value); ask.current = e.target.value; dress(); }} /><span role="status">{q ? `${shown?.n} of ${shown?.of}` : shown?.of}</span></div>}
      {children}
    </div>
  );
}
