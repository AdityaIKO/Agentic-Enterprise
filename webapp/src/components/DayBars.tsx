"use client";
/** Columns per day, stacked by platform, with the figures of a day under the pointer, the finger or the arrow keys, and the same figures as a table. */
import { useRef, useState } from "react";
import { dayOf, short } from "@/lib/format";

export interface Series { name: string; color: string; values: number[] }
/** 1, 2, 2.5 or 5 times a power of ten: the axis ends on a round number just above the highest column. */
const roundUp = (x: number) => { if (x <= 4) return 4; const p = 10 ** Math.floor(Math.log10(x)); return [1, 2, 2.5, 4, 5, 10].map((m) => m * p).find((v) => v >= x)!; };
export function DayBars({ title, days, series, unit = "" }: { title: string; days: string[]; series: Series[]; unit?: string }) {
  const [on, setOn] = useState<number | null>(null), box = useRef<HTMLDivElement>(null), used = series.filter((s) => s.values.some((v) => v > 0)), sums = days.map((_, i) => used.reduce((a, s) => a + s.values[i], 0)), top = roundUp(Math.max(0, ...sums));
  const say = (v: number) => `${unit}${Math.round(v * 10) % 10 ? (Math.round(v * 10) / 10).toLocaleString("en-US") : Math.round(v).toLocaleString("en-US")}`, at = (x: number) => { const r = box.current!.getBoundingClientRect(); setOn(Math.max(0, Math.min(days.length - 1, Math.floor(((x - r.left) / r.width) * days.length)))); };
  const marks = days.length <= 7 ? days.map((_, i) => i) : [0, Math.round((days.length - 1) / 2), days.length - 1];
  return (
    <figure className="daybars">
      <figcaption><b>{title}</b>{used.length > 1 && <span className="keys">{used.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name}</span>)}</span>}</figcaption>
      <div className="plot">
        <div className="grid" aria-hidden="true">{[top, top / 2, 0].map((v) => <span key={v}><em>{unit}{short(v)}</em></span>)}</div>
        <div className="cols" ref={box} tabIndex={0} role="img" aria-label={`${title}: ${say(sums.reduce((a, b) => a + b, 0))} from ${dayOf(days[0])} to ${dayOf(days.at(-1))}. Arrow keys go from day to day.`}
          onPointerMove={(e) => at(e.clientX)} onPointerDown={(e) => at(e.clientX)} onPointerLeave={(e) => e.pointerType === "mouse" && setOn(null)} onBlur={() => setOn(null)}
          onKeyDown={(e) => { const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (d) { e.preventDefault(); setOn(Math.max(0, Math.min(days.length - 1, (on ?? (d > 0 ? -1 : days.length)) + d))); } }}>
          {days.map((d, i) => <span key={d} className={on === i ? "on" : ""}>{used.map((s) => s.values[i] > 0 && <i key={s.name} style={{ height: `${(100 * s.values[i]) / top}%`, background: s.color }} />)}</span>)}
          {on !== null && <div className="tip" role="status" style={on < days.length / 2 ? { insetInlineStart: `${(100 * (on + 1)) / days.length}%` } : { insetInlineEnd: `${100 - (100 * on) / days.length}%` }}><b>{dayOf(days[on])}</b>{used.length ? used.map((s) => <span key={s.name}><i style={{ background: s.color }} />{s.name} <strong>{say(s.values[on])}</strong></span>) : <span>{say(0)}</span>}</div>}
        </div>
        <div className="days" aria-hidden="true">{marks.map((i) => <span key={i} style={{ insetInlineStart: `${(100 * (i + 0.5)) / days.length}%` }} data-end={i === 0 ? "first" : i === days.length - 1 ? "last" : undefined}>{dayOf(days[i])}</span>)}</div>
      </div>
      <details className="more small"><summary>As a table</summary><div className="table" style={{ maxHeight: 260, overflow: "auto" }}><table className="small"><thead><tr><th>Day</th>{used.map((s) => <th key={s.name} className="num">{s.name}</th>)}</tr></thead><tbody>{days.map((d, i) => sums[i] > 0 && <tr key={d}><td>{dayOf(d)}</td>{used.map((s) => <td key={s.name} className="num">{say(s.values[i])}</td>)}</tr>)}</tbody></table></div></details>
    </figure>
  );
}
