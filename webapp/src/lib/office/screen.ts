/** Screen-space helper for the office drawing, pure so it can be tested: lifts speech bubbles so they do not cover other people's name tags or each other.
 *  Coordinates are screen units (x right, y up). A bubble is anchored at its bottom centre, a tag at its centre. */
export interface BubbleBox { id: number; owner: string; x: number; y: number; w: number; h: number }
export interface TagBox { owner: string; x: number; y: number; w: number; h: number }
interface R { l: number; r: number; b: number; t: number }
const hit = (a: R, b: R, gap = 0.04) => a.l < b.r + gap && b.l < a.r + gap && a.b < b.t + gap && b.b < a.t + gap;

/** Extra height per bubble id. Bubbles are placed in id order (oldest first); each rises in small steps until it is clear, up to `max`. */
export function liftBubbles(bubbles: BubbleBox[], tags: TagBox[], stepUp = 0.2, max = 4): Record<number, number> {
  const out: Record<number, number> = {}, placed: R[] = [];
  const tagR = tags.map((t) => ({ owner: t.owner, r: { l: t.x - t.w / 2, r: t.x + t.w / 2, b: t.y - t.h / 2, t: t.y + t.h / 2 } }));
  for (const b of [...bubbles].sort((p, q) => p.id - q.id)) {
    let lift = 0; const box = (): R => ({ l: b.x - b.w / 2, r: b.x + b.w / 2, b: b.y + lift, t: b.y + lift + b.h });
    while (lift < max && (tagR.some((t) => t.owner !== b.owner && hit(box(), t.r)) || placed.some((p) => hit(box(), p)))) lift += stepUp;
    out[b.id] = lift; placed.push(box());
  }
  return out;
}
