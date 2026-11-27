/** How fresh the tracked vessels' AIS positions are. No imports beyond types, so Division 7 and the goals can use it without pulling in the tracker. */
import type { Store } from "../types";

export const STALE_H = 24, LOST_H = 48;                  // no position for 24 h: "last seen"; 48 h: Division 7 notes it
const H = 3600000;

export function trackHealth(s: Store, now = Date.now()) {
  const live = Object.values(s.vessels ?? {}).filter((v) => v.mmsi && v.phase !== "arrived");
  const silent = live.filter((v) => (v.last ? now - Date.parse(v.last.at) : now - Date.parse(v.since)) >= LOST_H * H);
  return { live: live.length, fresh: live.filter((v) => v.last && now - Date.parse(v.last.at) < STALE_H * H).length, silent };
}
