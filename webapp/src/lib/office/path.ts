/** Simple path-following for the office: A* on a half-metre grid around the furniture, then straightened where there is a clear line. Pure, no rendering. */
import { FLOOR, OBSTACLES, type Pt, type Rect } from "./layout";

const CELL = 0.5, PAD = 0.3, EDGE = 0.4;
const NX = Math.round((FLOOR.x1 - FLOOR.x0) / CELL), NZ = Math.round((FLOOR.z1 - FLOOR.z0) / CELL);
const inRect = (p: Pt, r: Rect, pad: number) => p.x > r.x0 - pad && p.x < r.x1 + pad && p.z > r.z0 - pad && p.z < r.z1 + pad;

/** True when a person can stand at p: on the floor and clear of furniture and glass walls. */
export function walkable(p: Pt, pad = PAD): boolean {
  if (p.x < FLOOR.x0 + EDGE || p.x > FLOOR.x1 - EDGE || p.z < FLOOR.z0 + EDGE || p.z > FLOOR.z1 - EDGE) return false;
  for (const r of OBSTACLES) if (inRect(p, r, pad)) return false;
  return true;
}
const center = (i: number, k: number): Pt => ({ x: FLOOR.x0 + (i + 0.5) * CELL, z: FLOOR.z0 + (k + 0.5) * CELL });
const cellOf = (p: Pt): [number, number] => [Math.min(NX - 1, Math.max(0, Math.floor((p.x - FLOOR.x0) / CELL))), Math.min(NZ - 1, Math.max(0, Math.floor((p.z - FLOOR.z0) / CELL)))];
let grid: Uint8Array | null = null;
function free(i: number, k: number) {
  if (i < 0 || k < 0 || i >= NX || k >= NZ) return false;
  if (!grid) { grid = new Uint8Array(NX * NZ); for (let a = 0; a < NX; a++) for (let b = 0; b < NZ; b++) grid[b * NX + a] = walkable(center(a, b)) ? 1 : 0; }
  return grid[k * NX + i] === 1;
}
/** Nearest free grid cell to p (p itself when it is already free). */
function nearestFreeCell(p: Pt): [number, number] {
  const [ci, ck] = cellOf(p); if (free(ci, ck)) return [ci, ck];
  let best: [number, number] = [ci, ck], bd = Infinity;
  for (let r = 1; r < 12 && bd === Infinity; r++) for (let i = ci - r; i <= ci + r; i++) for (let k = ck - r; k <= ck + r; k++) {
    if (!free(i, k)) continue; const c = center(i, k), d = (c.x - p.x) ** 2 + (c.z - p.z) ** 2; if (d < bd) { bd = d; best = [i, k]; }
  }
  return best;
}
/** True when the straight line a to b stays clear. */
export function segmentClear(a: Pt, b: Pt): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.15));
  for (let i = 0; i <= n; i++) if (!walkable({ x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n })) return false;
  return true;
}

/** Waypoints from a to b, not including a. The last point is b when b is free, else the nearest free spot. Empty when a is already there. */
export function findPath(a: Pt, b: Pt): Pt[] {
  if (Math.hypot(b.x - a.x, b.z - a.z) < 0.05) return [];
  const goal = walkable(b) ? b : center(...nearestFreeCell(b));
  if (walkable(a) && segmentClear(a, goal)) return [goal];
  const [si, sk] = nearestFreeCell(a), [gi, gk] = nearestFreeCell(goal), N = NX * NZ, id = (i: number, k: number) => k * NX + i;
  const g = new Float32Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), closed = new Uint8Array(N), open: number[] = [id(si, sk)];
  g[id(si, sk)] = 0; const h = (i: number, k: number) => Math.hypot(i - gi, k - gk);
  while (open.length) {
    let bi = 0; for (let j = 1; j < open.length; j++) { const o = open[j], b0 = open[bi]; if (g[o] + h(o % NX, Math.floor(o / NX)) < g[b0] + h(b0 % NX, Math.floor(b0 / NX))) bi = j; }
    const cur = open.splice(bi, 1)[0]; if (closed[cur]) continue; closed[cur] = 1;
    const ci = cur % NX, ck = Math.floor(cur / NX); if (ci === gi && ck === gk) break;
    for (let di = -1; di <= 1; di++) for (let dk = -1; dk <= 1; dk++) {
      if (!di && !dk) continue; const ni = ci + di, nk = ck + dk; if (!free(ni, nk)) continue;
      if (di && dk && (!free(ci + di, ck) || !free(ci, ck + dk))) continue;          // never cut a corner
      const n = id(ni, nk), c = g[cur] + (di && dk ? Math.SQRT2 : 1); if (c < g[n]) { g[n] = c; from[n] = cur; open.push(n); }
    }
  }
  const cells: Pt[] = []; let c = id(gi, gk); if (from[c] === -1 && c !== id(si, sk)) return [goal];       // unreachable: walk straight (does not happen on this floor plan; covered by a test)
  while (c !== -1) { cells.unshift(center(c % NX, Math.floor(c / NX))); c = from[c]; }
  const pts = [...cells, goal], out: Pt[] = []; let at = walkable(a) ? a : pts[0], i = 0;
  if (at !== a) out.push(at);
  while (i < pts.length) { let j = pts.length - 1; while (j > i && !segmentClear(at, pts[j])) j--; out.push(pts[j]); at = pts[j]; i = j + 1; }
  return out;
}
