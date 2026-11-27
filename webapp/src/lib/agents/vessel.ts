/** Vessel tracker (Workstream 4): follows the ship that carries an order, from the B/L to arrival, on live AIS positions.
 *  The owner links a shipment to the vessel once the B/L is out (/track in Bot Operasi, or the order page). The AIS client (ops/ais.ts)
 *  subscribes to exactly those vessels by MMSI and hands every position to applyAis(). This module is pure: no network, no clock of its own.
 *  What it does with a position:
 *   - keeps the last known position and a thinned track, so a gap in the feed (open ocean, no replay) never loses where the ship was seen;
 *   - places it on the route from ports.ts and estimates the days still to go from distance and recent speed. No position is ever guessed:
 *     with no fresh signal it says "last seen" and when;
 *   - notices milestones (departed, through Suez or round the Cape, near the destination, arrived). Each becomes ONE proposal for the owner
 *     (vessel_update): the shipment status change, if any, plus a short buyer update to edit and send. Nothing changes and nothing is sent
 *     before the owner approves. Sailed shipments then move the lead registry to "shipped" through its usual evidence.
 *  Idea and message format follow the OceanLine AIS feed of the port ecosystem group project (aisstream.io); the code here is KCMAS's own. */
import type { Order, Shipment, Store } from "../types";
import { audit, propose } from "../store";
import { decide } from "../governance";
import { STALE_H, LOST_H } from "./vessel-health";
export { STALE_H, LOST_H, trackHealth } from "./vessel-health";
import { findPort, routesFor, onRoute, placeOf, nm, WP, PORTS, type Pt, type RoutePlan } from "./ports";

export interface Fix extends Pt { at: string; sog?: number; cog?: number; nav?: number }
export interface StaticInfo { imo?: string; name?: string; destination?: string; etaReported?: string; at: string }
export type Phase = "waiting" | "in_port" | "at_sea" | "near" | "arrived";
export interface VesselTrack {
  shipmentId: string; orderId: string; vessel: string; mmsi?: string; imo?: string; bl?: string;
  since: string; by: string; fixes: Fix[]; last?: Fix; info?: StaticInfo;
  phase: Phase; seenInPort?: boolean; passed: string[]; milestones: string[]; route?: string; stoppedAt?: string;
  watch?: boolean; dest?: string;            // watch only: a vessel followed by its number alone, with no order or B/L in KCMAS (no milestones, no proposals)
  seek?: Seek;                               // looking for the MMSI from the name or IMO in the ships' own broadcasts (see applyAis)
}
export interface Seek { name?: string; imo?: string; until: string; candidates: { name: string; mmsi: string; imo?: string; dest?: string }[]; failed?: boolean }
export const SEEK_MIN = 30;                  // how long to listen for the ship's broadcast before saying it was not heard

export const AGENT = "Vessel tracker";
export const KEEP_FIXES = 200, THIN_MIN = 30;            // keep one position per 30 minutes, at most 200 (about four days at full rate, far longer at sea)
export const NEAR_NM = 300, PORT_NM = 15, ARRIVE_NM = 25, LEFT_NM = 30, OFF_ROUTE_NM = 400;   // arrival counts the anchorage outside the port
export const BUYER_WP = new Set(["port_said", "good_hope", "hormuz"]);   // waypoints worth a buyer update
export const CANAL_DAYS = 1;                             // waiting and transit allowance while Suez is still ahead

const H = 3600000, DAY = 24 * H;
const iso = (t: number) => new Date(t).toISOString();

// ---------------------------------------------------------------- reading aisstream messages

/** aisstream time_utc looks like "2026-11-25 03:14:07.123456 +0000 UTC". Returns ISO, or undefined. */
export function aisTime(raw?: string): string | undefined {
  if (!raw) return undefined;
  const m = String(raw).match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})/); if (!m) return undefined;
  const t = Date.parse(`${m[1]}T${m[2]}Z`); return isNaN(t) ? undefined : iso(t);
}
export type AisMsg = { kind: "position"; mmsi: string; name?: string; fix: Fix } | { kind: "static"; mmsi: string; info: StaticInfo } | { kind: "error"; error: string };

/** One aisstream message (already JSON-parsed) to a position, static data or an error. Anything else gives null. */
export function parseAis(msg: unknown, receivedAt = iso(Date.now())): AisMsg | null {
  const m = msg as Record<string, any>; if (!m || typeof m !== "object") return null;
  if (typeof m.error === "string") return { kind: "error", error: m.error };
  const meta = m.MetaData ?? {}, mmsi = String(meta.MMSI ?? "").trim(); if (!/^\d{9}$/.test(mmsi)) return null;
  const at = aisTime(meta.time_utc) ?? receivedAt;
  if (m.MessageType === "PositionReport") {
    const pr = m.Message?.PositionReport ?? {}, lat = Number(meta.latitude ?? pr.Latitude), lon = Number(meta.longitude ?? pr.Longitude);
    if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) return null;
    const sog = Number(pr.Sog), cog = Number(pr.Cog), nav = Number(pr.NavigationalStatus);
    return { kind: "position", mmsi, name: String(meta.ShipName ?? "").trim() || undefined,
      fix: { lat, lon, at, ...(isFinite(sog) && sog < 102.3 ? { sog } : {}), ...(isFinite(cog) && cog < 360 ? { cog } : {}), ...(isFinite(nav) ? { nav } : {}) } };
  }
  if (m.MessageType === "ShipStaticData") {
    const sd = m.Message?.ShipStaticData ?? {}, e = sd.Eta ?? {};
    const imo = Number(sd.ImoNumber) > 0 ? String(sd.ImoNumber) : undefined;
    let etaReported: string | undefined;
    if (e.Month >= 1 && e.Month <= 12 && e.Day >= 1 && e.Day <= 31) {                     // the crew types month, day and time, no year
      const now = new Date(at), y = now.getUTCFullYear(), t = (yr: number) => Date.UTC(yr, e.Month - 1, e.Day, e.Hour < 24 ? e.Hour : 0, e.Minute < 60 ? e.Minute : 0);
      etaReported = iso(t(y) < now.getTime() - 60 * DAY ? t(y + 1) : t(y));
    }
    return { kind: "static", mmsi, info: { imo, name: String(sd.Name ?? meta.ShipName ?? "").trim() || undefined, destination: String(sd.Destination ?? "").trim() || undefined, etaReported, at } };
  }
  return null;
}

// ---------------------------------------------------------------- linking a shipment to a vessel

/** "/track SO-2402 MV Baltic Star 563012345 BL-123" : order, then vessel name, then MMSI (9 digits) or IMO (7 digits), then the B/L number. */
export function parseTrack(text: string): { orderId: string; vessel: string; mmsi?: string; imo?: string; bl?: string } | { error: string } {
  const t = text.trim().split(/\s+/).filter(Boolean);
  const orderId = (t[0] ?? "").toUpperCase(); if (!/^SO-\d+$/.test(orderId)) return { error: "Start with the order, for example: /track SO-2402 MV Baltic Star 563012345 BL-123" };
  const k = t.findIndex((x, i) => i > 0 && /^(imo:?)?\d{7}$|^(mmsi:?)?\d{9}$/i.test(x));
  if (k < 0) return { error: "Add the vessel's MMSI (9 digits, from the carrier or a public vessel site) or IMO (7 digits, often on the B/L)." };
  const id = t[k].replace(/^(imo|mmsi):?/i, ""), vessel = t.slice(1, k).join(" ").trim(), bad = badId(id); if (bad) return { error: bad };
  if (!vessel) return { error: "Put the vessel name before the number, as it is on the B/L." };
  const bl = t.slice(k + 1).join(" ").trim() || undefined;
  return { orderId, vessel, ...(id.length === 9 ? { mmsi: id } : { imo: id }), ...(bl ? { bl } : {}) };
}

const ID = /^(imo:?)?\d{7}$|^(mmsi:?)?\d{9}$/i;
/** IMO numbers end in a check digit: the first six digits times 7, 6, 5, 4, 3, 2, summed, last digit. A ship's MMSI starts with 2 to 7. */
export const validImo = (x: string) => /^\d{7}$/.test(x) && [...x.slice(0, 6)].reduce((a, d, i) => a + Number(d) * (7 - i), 0) % 10 === Number(x[6]);
export const validMmsi = (x: string) => /^[2-7]\d{8}$/.test(x);
const badId = (id: string) => id.length === 7 ? (validImo(id) ? undefined : `${id} is not a valid IMO number (its check digit does not match). Check it on the B/L.`) : validMmsi(id) ? undefined : `${id} does not look like a ship's MMSI (a ship's MMSI starts with 2 to 7).`;
/** "563012345", "IMO 9301234", "563012345 MV Baltic Star to Mersin": a vessel number, then optionally the name and "to <port>". No order needed. */
export function parseWatch(text: string): { vessel?: string; mmsi?: string; imo?: string; dest?: string } | { error: string } {
  const t = text.trim().replace(/\bimo\s+(?=\d{7}\b)/i, "IMO").replace(/\bmmsi\s+(?=\d{9}\b)/i, "MMSI").split(/\s+/).filter(Boolean);
  const k = t.findIndex((x) => ID.test(x));
  if (k < 0) {                                              // a name only: found later from the ship's own broadcast
    const m0 = t.join(" ").match(/^(.*?)\s*\bto\s+(.+)$/i), name = (m0 ? m0[1] : t.join(" ")).trim(), dest = m0?.[2].trim() || undefined;
    if (!/[a-z]{3,}/i.test(name)) return { error: "Send the vessel's name (MSC AMEERA III), its MMSI (9 digits) or its IMO (7 digits). Add \"to Mersin\" if you know the destination." };
    return { vessel: name, ...(dest ? { dest } : {}) };
  }
  const id = t[k].replace(/^(imo|mmsi):?/i, ""), bad = badId(id); if (bad) return { error: bad };
  const rest = [...t.slice(0, k), ...t.slice(k + 1)].join(" ");
  const m = rest.match(/^(.*?)\s*\bto\s+(.+)$/i), vessel = (m ? m[1] : rest).trim() || undefined, dest = m?.[2].trim() || undefined;
  return { ...(id.length === 9 ? { mmsi: id } : { imo: id }), ...(vessel ? { vessel } : {}), ...(dest ? { dest } : {}) };
}
/** Follows a vessel by its number alone (an old B/L, someone else's cargo, a demo). Positions and a rough ETA only: no order, no milestones, no proposals. */
export function watchVessel(s: Store, a: { vessel?: string; mmsi?: string; imo?: string; dest?: string }, by = "owner", now = Date.now()): VesselTrack {
  const id = a.mmsi ?? a.imo ?? (a.vessel ? shipName(a.vessel).replace(/ /g, "-") : undefined); if (!id) throw new Error("Give the vessel's name, MMSI or IMO number.");
  s.vessels ??= {};
  const key = `W-${id}`, old = s.vessels[key];
  const seek: Seek | undefined = a.mmsi ? undefined : { name: a.vessel ? shipName(a.vessel) : undefined, imo: a.imo, until: iso(now + SEEK_MIN * 60000), candidates: [] };
  const v: VesselTrack = old ? { ...old, vessel: a.vessel ?? old.vessel, dest: a.dest ?? old.dest, ...(old.mmsi ? {} : { seek }) }
    : { shipmentId: key, orderId: "", vessel: a.vessel ?? (a.mmsi ? `MMSI ${a.mmsi}` : `IMO ${a.imo}`), mmsi: a.mmsi, imo: a.imo, since: iso(now), by, fixes: [], phase: "waiting", passed: [], milestones: [], watch: true, dest: a.dest, ...(seek ? { seek } : {}) };
  s.vessels[key] = v;
  audit(s, by, "vessel.watched", `${v.vessel}${a.mmsi ? `, MMSI ${a.mmsi}` : a.imo ? `, IMO ${a.imo}` : ", MMSI to be found"}${a.dest ? `, to ${a.dest}` : ""}`);
  return v;
}

/** Links an order's shipment to a vessel. Recording what the owner told us is the tracker's own data, not a business commitment. */
export function track(s: Store, a: { orderId: string; vessel: string; mmsi?: string; imo?: string; bl?: string }, by = "owner", now = Date.now()): VesselTrack {
  const o = s.orders.find((x) => x.id === a.orderId); if (!o) throw new Error(`No order ${a.orderId}.`);
  const sh = s.shipments.find((x) => x.orderId === o.id); if (!sh) throw new Error(`${o.id} has no shipment booked yet. Book it first, then track the vessel.`);
  if (!a.mmsi && !a.imo) throw new Error("Give the MMSI or the IMO number.");
  s.vessels ??= {};
  const old = s.vessels[sh.id], same = old && (a.mmsi ? old.mmsi === a.mmsi : old.imo === a.imo);
  const v: VesselTrack = same ? { ...old!, vessel: a.vessel, bl: a.bl ?? old!.bl, imo: a.imo ?? old!.imo }
    : { shipmentId: sh.id, orderId: o.id, vessel: a.vessel, mmsi: a.mmsi, imo: a.imo, bl: a.bl, since: iso(now), by, fixes: [], phase: "waiting", passed: [], milestones: [] };
  s.vessels[sh.id] = v;
  audit(s, by, "vessel.tracked", `${sh.id} (${o.id}): ${a.vessel}${a.mmsi ? `, MMSI ${a.mmsi}` : `, IMO ${a.imo}`}`);   // the B/L number stays out of the audit text
  return v;
}
export function untrack(s: Store, orderId: string, by = "owner"): boolean {
  const id = orderId.trim().replace(/^(imo|mmsi):?\s*/i, "");
  const w = Object.entries(s.vessels ?? {}).find(([, v]) => v.watch && (v.mmsi === id || v.imo === id || shipName(v.vessel) === shipName(id)));
  if (w) { delete s.vessels![w[0]]; audit(s, by, "vessel.untracked", w[0]); return true; }
  const sh = s.shipments.find((x) => x.orderId === orderId.toUpperCase()); if (!sh || !s.vessels?.[sh.id]) return false;
  delete s.vessels[sh.id]; audit(s, by, "vessel.untracked", sh.id); return true;
}
/** A ship's name as AIS writes it: upper case, no "MV" in front, single spaces. */
export const shipName = (x: string) => x.toUpperCase().replace(/[^A-Z0-9 ]+/g, " ").replace(/\s+/g, " ").trim().replace(/^(MV|M V|MS|MT|M S)\s+/, "");
/** Vessels whose MMSI is still being looked for, until their search time runs out. */
export const seekList = (s: Store, now = Date.now()) => Object.values(s.vessels ?? {}).filter((v) => !v.mmsi && v.seek && !v.seek.failed && Date.parse(v.seek.until) > now);
/** Matches a ship's broadcast (name, IMO, MMSI) to the vessels being looked for. An exact name or the IMO links it; a near name is kept as a choice. */
export function resolveSeeks(s: Store, msgs: AisMsg[], now = Date.now()): string[] {
  const found: string[] = [];
  for (const [key, v] of Object.entries(s.vessels ?? {})) {
    if (v.mmsi || !v.seek || v.seek.failed) continue;
    for (const m of msgs) {
      if (m.kind !== "static") continue;
      const nm0 = m.info.name ? shipName(m.info.name) : "", hit = (v.seek.imo && m.info.imo === v.seek.imo) || (v.seek.name && nm0 === v.seek.name);
      if (hit) {
        v.mmsi = m.mmsi; v.imo ??= m.info.imo; if (m.info.name) v.vessel = m.info.name; v.info = m.info; delete v.seek;
        const nk = `W-${m.mmsi}`; if (nk !== key) { delete s.vessels![key]; v.shipmentId = nk; s.vessels![nk] = v; }
        audit(s, "Vessel tracker", "vessel.found", `${v.vessel}: MMSI ${m.mmsi}${m.info.imo ? `, IMO ${m.info.imo}` : ""} from its own broadcast`); found.push(m.mmsi); break;
      }
      if (v.seek.name && nm0 && nm0 !== v.seek.name && (nm0.startsWith(v.seek.name + " ") || v.seek.name.startsWith(nm0 + " ")) && !v.seek.candidates.some((c) => c.mmsi === m.mmsi) && v.seek.candidates.length < 5)
        v.seek.candidates.push({ name: m.info.name!, mmsi: m.mmsi, imo: m.info.imo, dest: m.info.destination });
    }
    if (v.seek && Date.parse(v.seek.until) <= now) v.seek.failed = true;
  }
  return found;
}
/** MMSIs to subscribe to: linked, with an MMSI, not yet arrived. */
export const watchList = (s: Store): string[] => [...new Set(Object.values(s.vessels ?? {}).filter((v) => v.mmsi && v.phase !== "arrived").map((v) => v.mmsi!))].sort();

// ---------------------------------------------------------------- where the ship is and when it gets there

export interface Position {
  place: string; ageH: number; stale: boolean; sog?: number; speedKn?: number; route?: string; toGoNm?: number; offRoute?: boolean;
  etaAis?: string; etaAlt?: { route: string; eta: string }; etaCarrier?: string; lateDays?: number; note: string[];
}
const loadPortOf = (sh: Pick<Shipment, "carrier">, v: VesselTrack) => PORTS.find((p) => p.load && v.fixes.some((f) => nm(f, p) <= PORT_NM)) ?? findPort(sh.carrier) ?? PORTS[0];

/** Recent speed: the median speed over ground of the last 48 h of positions while under way (> 3 kn). */
export function recentSpeed(v: VesselTrack): number | undefined {
  const last = v.last ? Date.parse(v.last.at) : 0;
  const xs = v.fixes.filter((f) => last - Date.parse(f.at) <= 48 * H && (f.sog ?? 0) > 3).map((f) => f.sog!).sort((a, b) => a - b);
  if (!xs.length) return v.last?.sog && v.last.sog > 3 ? v.last.sog : undefined;
  return xs[Math.floor(xs.length / 2)];
}

function bestRoute(p: Pt, plans: RoutePlan[], v: VesselTrack) {
  const seen = plans.map((r) => ({ r, at: onRoute(p, r), hist: v.fixes.reduce((m, f) => Math.max(m, onRoute(f, r).offNm), 0) }));
  return seen.sort((a, b) => a.hist - b.hist || a.at.offNm - b.at.offNm);
}

export function position(v: VesselTrack, o: Pick<Order, "destination" | "country">, sh: Pick<Shipment, "carrier"> & { eta?: string }, now = Date.now()): Position | null {
  const f = v.last; if (!f) return null;
  const ageH = Math.max(0, Math.round((now - Date.parse(f.at)) / H)), stale = ageH >= STALE_H, note: string[] = [];
  const to = findPort(o.destination) ?? findPort(o.country), from = loadPortOf(sh, v), speed = recentSpeed(v);
  const out: Position = { place: placeOf(f), ageH, stale, sog: f.sog, speedKn: speed, etaCarrier: sh.eta, note };
  if (stale) note.push(`No AIS position for ${ageH} h. Coverage far from the coast is patchy, so this is where the ship was last seen, not where it is now.`);
  if (!to) { note.push(`No sea route in the table for "${o.destination}", so no ETA from AIS. The carrier's ETA stands.`); return out; }
  const plans = routesFor(from, to); if (!plans.length) { note.push(`No sea route in the table for ${to.name}. The carrier's ETA stands.`); return out; }
  const ranked = bestRoute(f, plans, v), best = ranked[0], other = ranked[1];
  out.route = best.r.name; out.toGoNm = best.at.toGoNm;
  if (best.at.offNm > OFF_ROUTE_NM) { out.offRoute = true; note.push(`The ship is ${best.at.offNm} nm off the routes known for ${to.name}. It may be calling at other ports first, so no ETA from AIS.`); return out; }
  if (!speed) { note.push(f.nav === 1 || f.nav === 5 ? "The ship is at anchor or moored, so there is no speed to work from." : "No recent speed under way, so no ETA from AIS yet."); return out; }
  const canal = best.r.name === "via Suez" && !best.at.passed.includes("port_said") ? CANAL_DAYS * DAY : 0;
  const eta = (toGo: number, extra: number) => iso(Date.parse(f.at) + (toGo / speed) * H + extra);
  out.etaAis = eta(best.at.toGoNm, canal);
  if (other && Math.abs(other.hist - best.hist) < 150 && other.at.offNm <= OFF_ROUTE_NM)      // not yet clear which way it goes (still east of Sri Lanka)
    out.etaAlt = { route: other.r.name, eta: eta(other.at.toGoNm, other.r.name === "via Suez" ? CANAL_DAYS * DAY : 0) };
  if (sh.eta) out.lateDays = Math.round((Date.parse(out.etaAis) - Date.parse(`${sh.eta}T12:00:00Z`)) / DAY);
  note.push(`Rough: ${best.at.toGoNm.toLocaleString("en-US")} nm to go ${best.r.name} at ${speed.toFixed(1)} kn${canal ? ", plus a day for the canal" : ""}. Weather, port calls and the canal queue change it.`);
  return out;
}

// ---------------------------------------------------------------- positions in, milestones out

type Milestone = { key: string; to?: Shipment["status"]; what: string };

/** Applies a batch of AIS messages. Returns the proposals it filed. Called by the AIS client, never by a model. */
export function applyAis(s: Store, msgs: AisMsg[], now = Date.now()): string[] {
  const filed: string[] = [];
  resolveSeeks(s, msgs, now);
  for (const v of Object.values(s.vessels ?? {})) {
    if (!v.mmsi) continue;
    const mine = msgs.filter((m) => m.kind !== "error" && m.mmsi === v.mmsi) as Exclude<AisMsg, { kind: "error" }>[];
    if (!mine.length) continue;
    for (const m of mine) {
      if (v.watch && /^(MMSI|IMO) \d+$/.test(v.vessel)) v.vessel = (m.kind === "static" ? m.info.name : m.name) ?? v.vessel;   // the ship's own name, once it reports it
      if (m.kind === "static") { v.info = { ...v.info, ...Object.fromEntries(Object.entries(m.info).filter(([, x]) => x !== undefined)) } as StaticInfo; continue; }
      const f = m.fix; if (v.last && Date.parse(f.at) <= Date.parse(v.last.at)) continue;       // late or repeated message
      v.last = f;
      const prev = v.fixes[v.fixes.length - 1];
      const moved = (prev?.sog ?? 0) > 1 !== (f.sog ?? 0) > 1;
      if (!prev || Date.parse(f.at) - Date.parse(prev.at) >= THIN_MIN * 60000 || moved) { v.fixes.push(f); if (v.fixes.length > KEEP_FIXES) v.fixes.splice(0, v.fixes.length - KEEP_FIXES); }
    }
    if (v.watch) continue;                                   // watch only: positions, no milestones
    const o = s.orders.find((x) => x.id === v.orderId), sh = s.shipments.find((x) => x.id === v.shipmentId);
    if (!o || !sh || !v.last) continue;
    for (const ms of milestones(v, o, sh, now)) { const id = fileUpdate(s, v, o, sh, ms, now); if (id) filed.push(id); }
  }
  return filed;
}

/** New milestones since the last batch. Updates the track's phase and waypoints. */
export function milestones(v: VesselTrack, o: Order, sh: Shipment, now = Date.now()): Milestone[] {
  const f = v.last!, out: Milestone[] = [], to = findPort(o.destination) ?? findPort(o.country);
  const nearLoad = PORTS.some((p) => p.load && nm(f, p) <= PORT_NM), farFromLoad = PORTS.every((p) => !p.load || nm(f, p) > LEFT_NM);
  const stopped = (f.sog ?? 0) < 1 || f.nav === 1 || f.nav === 5;
  if (nearLoad) v.seenInPort = true;
  if ((v.phase === "waiting" || v.phase === "in_port") && nearLoad) v.phase = "in_port";
  if ((v.phase === "waiting" || v.phase === "in_port") && farFromLoad && (v.seenInPort || now >= Date.parse(`${sh.etd}T00:00:00Z`))) {
    v.phase = "at_sea";
    if (v.seenInPort || ["booked", "docs", "gated-in"].includes(sh.status)) out.push({ key: "departed", to: ["sailed", "arrived"].includes(sh.status) ? undefined : "sailed", what: v.seenInPort ? "left the load port" : "is at sea (first seen after the ETD)" });
  }
  if (to && v.phase !== "waiting" && v.phase !== "in_port") {
    const plans = routesFor(loadPortOf(sh, v), to);
    if (plans.length) {
      const best = bestRoute(f, plans, v)[0];
      if (best.at.offNm <= OFF_ROUTE_NM) {
        v.route = best.r.name;
        for (const k of best.at.passed) if (!v.passed.includes(k)) { v.passed.push(k); if (BUYER_WP.has(k)) out.push({ key: `passed:${k}`, what: `passed ${WP[k].label}` }); }
      }
    }
    const d = nm(f, to);
    if (v.phase === "at_sea" && d <= NEAR_NM) { v.phase = "near"; out.push({ key: "near", what: `is about ${Math.round(d)} nm from ${to.name}` }); }
    if (v.phase !== "arrived" && d <= ARRIVE_NM && stopped) { v.phase = "arrived"; out.push({ key: "arrived", to: sh.status === "arrived" ? undefined : "arrived", what: `has arrived at ${to.name}` }); }
  }
  if (stopped && !nearLoad && v.phase === "at_sea") v.stoppedAt ??= f.at; else if (!stopped) v.stoppedAt = undefined;
  return out.filter((m) => !v.milestones.includes(m.key));
}

function fileUpdate(s: Store, v: VesselTrack, o: Order, sh: Shipment, ms: Milestone, now: number): string | undefined {
  v.milestones.push(ms.key);
  for (const p of s.proposals.filter((x) => x.status === "pending" && x.action.type === "vessel_update" && (x.action.data as any)?.shipmentId === sh.id && !(x.action.data as any)?.to))
    decide(s, p.id, "rejected", "system (newer vessel update)", { system: true, reason: { code: "timing", text: "A newer position replaced this update." } });
  const pos = position(v, o, sh, now), eta = pos?.etaAis ? pos.etaAis.slice(0, 10) : undefined;
  const text = buyerUpdate(o, v, ms, pos);
  const p = propose(s, { agent: AGENT, title: `${v.vessel} ${ms.what} (${o.id})`, level: 2,
    summary: `${ms.to ? `Set ${sh.id} to "${ms.to}" and ` : ""}send ${o.buyer} a short update. AIS ${pos?.stale ? `last seen ${pos.ageH} h ago` : "position is current"}, ${pos?.place ?? "position unknown"}.${eta ? ` Rough ETA ${eta} (carrier ${sh.eta}).` : ""}`,
    detail: text, action: { type: "vessel_update", data: { shipmentId: sh.id, orderId: o.id, leadId: o.leadId, milestone: ms.key, ...(ms.to ? { to: ms.to } : {}), text } } });
  return p.id;
}

/** The buyer's message: vessel, where it is, the ETA the carrier gave and, if it differs by 2 days or more, the tracker's rough one. No B/L number, no prices. */
export function buyerUpdate(o: Order, v: VesselTrack, ms: Milestone, pos: Position | null): string {
  const lines = [`Dear ${o.buyer || "Sir or Madam"},`, "",
    `A quick update on your order ${o.id}: the vessel ${v.vessel} ${ms.what}${pos && !pos.stale && ms.key !== "arrived" && ms.key !== "near" && !/^passed/.test(ms.key) ? `, now ${pos.place}` : ""}.`];
  if (ms.key === "arrived") lines.push("Please let us know if your clearing agent needs anything from us for the release.");
  else {
    const late = pos?.lateDays ?? 0;
    lines.push(pos?.etaAis && Math.abs(late) >= 2 ? `The carrier's ETA is ${o.destination ? `${o.destination} ` : ""}${fmt(pos.etaCarrier ?? "")}. From the ship's current speed it looks closer to ${fmt(pos.etaAis.slice(0, 10))}; we will confirm when the carrier updates it.`
      : `Expected arrival${o.destination ? ` at ${o.destination}` : ""}: ${fmt(pos?.etaCarrier ?? "")}, as given by the carrier.`);
    if (ms.key === "near") lines.push("Your clearing agent can get ready for the documents now.");
  }
  lines.push("", "Best regards");
  return lines.join("\n");
}
const fmt = (d: string) => { const t = Date.parse(`${d.slice(0, 10)}T12:00:00Z`); return isNaN(t) ? d : new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }); };

// ---------------------------------------------------------------- texts and checks

export function trackText(s: Store, v: VesselTrack, now = Date.now()): string {
  const o = v.watch ? { destination: v.dest ?? v.info?.destination ?? "", country: "" } : s.orders.find((x) => x.id === v.orderId);
  const sh = v.watch ? { carrier: "", eta: undefined } : s.shipments.find((x) => x.id === v.shipmentId);
  const head = `${v.watch ? "Watching" : v.orderId} · ${v.vessel}${v.mmsi ? ` · MMSI ${v.mmsi}` : ""}${v.imo ? ` · IMO ${v.imo}` : ""}`;
  if (!v.mmsi && v.seek && !v.seek.failed && Date.parse(v.seek.until) > now) return `${head}\nLooking for it: listening for the ship's own broadcast of its name${v.seek.imo ? " and IMO" : ""} (ships send it every few minutes) until ${v.seek.until.slice(11, 16)} UTC.${v.seek.candidates.length ? ` Similar names heard: ${v.seek.candidates.map((c) => `${c.name} (MMSI ${c.mmsi})`).join(", ")}.` : ""}`;
  if (!v.mmsi && v.seek) return `${head}\nNot heard in ${SEEK_MIN} minutes. The ship may be out of range of land receivers (open ocean) or the name may be written differently.${v.seek.candidates.length ? ` Similar names heard: ${v.seek.candidates.map((c) => `${c.name} (MMSI ${c.mmsi})`).join(", ")}; send the MMSI of the right one.` : " Send its MMSI instead (a public vessel site shows it, search the name or IMO), or try again later."}`;
  if (!v.mmsi) return `${head}\nWaiting for the MMSI: AIS follows ships by MMSI. Send the name or IMO again to look for it, or the MMSI if you have it.`;
  if (!o || !sh) return `${head}\nThe order or shipment is gone.`;
  const p = position(v, o, sh, now);
  if (!p) return `${head}\nNo position yet. ${now - Date.parse(v.since) > LOST_H * H ? `Nothing for ${Math.round((now - Date.parse(v.since)) / H)} h: check the MMSI with the carrier.` : "The first one usually comes within minutes near the coast."}`;
  const imoClash = v.imo && v.info?.imo && v.imo !== v.info.imo ? [`Careful: the ship reports IMO ${v.info.imo}, not ${v.imo}. Check the MMSI.`] : [];
  return [head, `${p.stale ? "Last seen" : "Now"} ${p.place}, ${p.ageH ? `${p.ageH} h ago` : "within the hour"}${p.sog !== undefined ? `, ${p.sog.toFixed(1)} kn` : ""}.${v.watch ? "" : ` Status: ${v.phase.replace("_", " ")}.`}`,
    `${p.etaCarrier ? `Carrier ETA ${p.etaCarrier}` : v.watch && !o.destination ? "No destination given (add \"to <port>\")" : "No carrier ETA"}${p.etaAis ? `. Rough ETA from AIS ${p.etaAis.slice(0, 10)} ${p.route}${p.lateDays ? ` (${p.lateDays > 0 ? `${p.lateDays} days later` : `${-p.lateDays} days earlier`})` : ""}` : ""}${p.etaAlt ? `; ${p.etaAlt.eta.slice(0, 10)} if ${p.etaAlt.route}` : ""}.`,
    ...(v.info?.destination ? [`The crew reports destination "${v.info.destination}"${v.info.etaReported ? `, ETA ${v.info.etaReported.slice(0, 16).replace("T", " ")} UTC` : ""}.`] : []),
    ...imoClash, ...p.note].join("\n");
}
