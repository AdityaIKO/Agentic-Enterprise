import { memo } from "react";
import s from "./login.module.css";

/** A wall of hexa-flower briquettes seen from the end. The cold ones draw the volcano of the logo, the burning ones the sky behind it. */
const W = 900, H = 1000, R = 21, DX = R * Math.sqrt(3), DY = R * 1.5, PEAK = { x: DX * 12.5, y: 346 };
const n2 = (v: number) => Math.round(v * 100) / 100;
/** The same "random" number for the same briquette, on the server and in the browser. */
const rnd = (i: number, j: number, k = 0) => { let h = (i * 374761393 + j * 668265263 + k * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

const flower = Array.from({ length: 60 }, (_, i) => { const a = (i / 60) * 2 * Math.PI, r = R * 0.985 * (0.875 + 0.125 * Math.cos(6 * a - Math.PI)); return `${i ? "L" : "M"}${n2(r * Math.cos(a))} ${n2(r * Math.sin(a))}`; }).join("") + "Z";
const cracks = [0, 1, 2].map((v) => Array.from({ length: 5 }, (_, c) => {
  let a = ((c + rnd(v, c)) / 5) * 2 * Math.PI, r = R * (0.12 + 0.2 * rnd(v, c, 1)), d = `M${n2(r * Math.cos(a))} ${n2(r * Math.sin(a))}`;
  for (let k = 2; k < 6 && r < R * 0.8; k++) { r += R * (0.12 + 0.12 * rnd(v, c, k)); a += (rnd(v, c, k + 9) - 0.5) * 0.7; d += `L${n2(r * Math.cos(a))} ${n2(r * Math.sin(a))}`; } return d;
}).join(""));

const inMountain = (x: number, y: number) => {
  const t = (y - PEAK.y) / (H - PEAK.y), dx = Math.abs(x - PEAK.x); if (t < 0) return false;
  return dx < 118 + 460 * t ** 1.75 && !(dx < 40 && y < PEAK.y + 118 * (1 - dx / 40));
};
/** From the middle outwards: white-hot near the crater, then orange, then a dull red. */
const TONES = [["#ffd487", "#ff8a24", "#ff4f00", "#b3260a"], ["#ffa244", "#ff5a0f", "#e23407", "#8c1a08"], ["#ff5a1a", "#cf2a0c", "#a31a0c", "#5e0f09"]];
interface Ember { x: number; y: number; heat: number; v: string; live: number }
const embers: Ember[] = [];
for (let j = -1; j * DY < H + R; j++) for (let i = -1; i * DX < W + R; i++) {
  const x = i * DX + (j & 1 ? DX / 2 : 0), y = j * DY, q = rnd(i, j), d = Math.hypot(x - PEAK.x, (y - PEAK.y) * 1.08), cold = inMountain(x, y);
  const heat = cold ? (q > 0.965 ? 0.16 + 0.2 * rnd(i, j, 4) : 0) : Math.min(1, 1.12 * Math.exp(-((d / 430) ** 1.7)) * (0.72 + 0.42 * q));
  if (heat > 0.035) embers.push({ x: n2(x), y: n2(y), heat: n2(cold ? heat * 1.6 : heat > 0.68 ? 0.9 + heat * 0.1 : heat > 0.38 ? 0.28 + heat * 0.95 : heat * 1.75), v: `${heat > 0.68 ? 0 : heat > 0.38 ? 1 : 2}${Math.floor(rnd(i, j, 7) * 3)}`, live: heat <= 0.68 && rnd(i, j, 5) > 0.74 ? n2(rnd(i, j, 6) * 6) : -1 });
}

export const Wall = memo(function Wall({ burning }: { burning: boolean }) {
  return (
    <svg className={`${s.wall} ${burning ? s.burning : ""}`} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="cold" x1=".2" y1="0" x2=".7" y2="1"><stop offset="0" stopColor="#2b2b31" /><stop offset="1" stopColor="#16161a" /></linearGradient>
        {TONES.map((t, k) => <radialGradient key={k} id={`tone${k}`}>{t.map((c, i) => <stop key={c} offset={[0, 0.36, 0.72, 1][i]} stopColor={c} />)}</radialGradient>)}
        <path id="end" d={flower} />
        <pattern id="stack" width={DX} height={DY * 2} patternUnits="userSpaceOnUse">
          {[[0, 0], [DX, 0], [DX / 2, DY], [0, DY * 2], [DX, DY * 2]].map(([x, y], k) => <g key={k} transform={`translate(${n2(x)} ${n2(y)})`}><use href="#end" fill="url(#cold)" stroke="#3a3a42" strokeWidth=".5" /><path d={cracks[k % 3 === 2 ? 1 : 0]} fill="none" stroke="#0c0c0e" strokeWidth=".8" /></g>)}
        </pattern>
        {TONES.flatMap((_, k) => cracks.map((d, v) => <g key={`${k}${v}`} id={`ember${k}${v}`}><use href="#end" fill={`url(#tone${k})`} /><path d={d} fill="none" stroke={["#fff0c4", "#ffc978", "#ff8a4a"][k]} strokeWidth=".8" strokeOpacity=".7" strokeLinejoin="round" /></g>))}
      </defs>
      <rect width={W} height={H} fill="#070708" /><rect width={W} height={H} fill="url(#stack)" />
      <g className={s.fire}>{embers.map((e) => <use key={`${e.x},${e.y}`} href={`#ember${e.v}`} x={e.x} y={e.y} opacity={e.heat} className={e.live >= 0 ? s.live : undefined} style={e.live >= 0 ? ({ animationDelay: `-${e.live}s`, "--o": e.heat } as React.CSSProperties) : undefined} />)}</g>
    </svg>
  );
});
