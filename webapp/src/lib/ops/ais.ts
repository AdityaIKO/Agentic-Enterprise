/** AIS client for the vessel tracker: WebSockets to aisstream.io, opened only while there is something to follow.
 *  Key: AISSTREAM_API_KEY in webapp/.env (free at https://aisstream.io). It is sent to aisstream only, in the subscription message, and is
 *  never logged, stored or shown. Without it the feed stays off and the tracker still records the vessels.
 *  Two connections at most (the account allows three):
 *   track   positions and voyage data of exactly the tracked MMSIs. What is sent: the key, a world bounding box (required) and the MMSIs.
 *   search  only while a vessel is looked for by name or IMO: every ship's voyage broadcast (name, IMO, MMSI, destination, sent about every
 *           six minutes), for up to 30 minutes, to find that ship's MMSI. Closed as soon as nothing is looked for.
 *  No order, buyer, B/L number or route leaves the app. aisstream has no uptime guarantee and no replay, so KCMAS keeps the last known
 *  position itself (agents/vessel.ts) and reconnects with backoff. Messages are buffered and written to the store at most every 30 s. */
import { load, transact, audit } from "../store";
import { applyAis, parseAis, watchList, seekList, type AisMsg } from "../agents/vessel";

export const AIS_URL = "wss://stream.aisstream.io/v0/stream";
export const FLUSH_MS = 30000, RECHECK_MS = 60000, MAX_BACKOFF_MS = 5 * 60000;
export type AisState = "off" | "idle" | "connecting" | "connected" | "error";
export interface AisStatus { state: AisState; since?: string; lastMessage?: string; messages: number; error?: string; mmsis: string[]; started: boolean; searching: number }
type Kind = "track" | "search";
interface Conn { ws?: WebSocket; sig: string; failedSig?: string; backoff: number; retryAt: number; state: AisState; error?: string; since?: string }

const g = globalThis as unknown as { __ais?: { status: AisStatus; conns: Record<Kind, Conn>; buf: AisMsg[]; timers: ReturnType<typeof setInterval>[] } };
const fresh = (): Conn => ({ sig: "", backoff: 5000, retryAt: 0, state: "idle" });
const S = () => (g.__ais ??= { status: { state: "off", messages: 0, mmsis: [], started: false, searching: 0 }, conns: { track: fresh(), search: fresh() }, buf: [], timers: [] });
export const aisStatus = (): AisStatus => { const st = S(), t = st.conns.track, q = st.conns.search;
  const state: AisState = st.status.state === "off" ? "off" : t.ws || t.state !== "idle" ? t.state : q.ws || q.state !== "idle" ? q.state : "idle";
  return { ...st.status, state, since: t.since ?? q.since, error: t.error ?? q.error, mmsis: [...st.status.mmsis] }; };
export const aisKey = () => (process.env.AISSTREAM_API_KEY ?? "").trim() || undefined;

/** The subscription messages. Exported for the test; the key is passed in, never read from a file here. */
export function subscription(key: string, mmsis: string[]) {
  return { APIKey: key, BoundingBoxes: [[[-90, -180], [90, 180]]], FiltersShipMMSI: mmsis.slice(0, 200), FilterMessageTypes: ["PositionReport", "ShipStaticData"] };
}
export function searchSubscription(key: string) {
  return { APIKey: key, BoundingBoxes: [[[-90, -180], [90, 180]]], FilterMessageTypes: ["ShipStaticData"] };
}
const clean = (e: unknown, key?: string) => { let t = String((e as Error)?.message ?? e ?? "error").slice(0, 200); if (key) t = t.split(key).join("[key]"); return t; };

function flush() {
  const st = S(); if (!st.buf.length) return;
  const batch = st.buf.splice(0, st.buf.length);
  try { transact((s) => { const filed = applyAis(s, batch); if (filed.length) audit(s, "Vessel tracker", "vessel.milestones", `${filed.length} update(s) filed for your approval`); }); }
  catch (e) { st.conns.track.error = clean(e); }
}

function close(c: Conn) { if (c.ws) { const w = c.ws; c.ws = undefined; w.close(); } c.sig = ""; }

function open(kind: Kind, key: string, sub: object, sig: string, wanted: () => Set<string> | null) {
  const st = S(), c = st.conns[kind];
  c.state = "connecting"; c.error = undefined; c.sig = sig;
  let ws: WebSocket;
  try { ws = new WebSocket(AIS_URL); } catch (e) { c.state = "error"; c.error = clean(e, key); c.retryAt = Date.now() + c.backoff; return; }
  ws.binaryType = "arraybuffer"; c.ws = ws;
  ws.onopen = () => { ws.send(JSON.stringify(sub)); c.state = "connected"; c.since = new Date().toISOString(); c.backoff = 5000; };
  ws.onmessage = (ev) => {
    let msg: unknown; try { msg = JSON.parse(typeof ev.data === "string" ? ev.data : new TextDecoder().decode(ev.data as ArrayBuffer)); } catch { return; }
    const m = parseAis(msg); if (!m) return;
    if (m.kind === "error") { c.state = "error"; c.error = clean(m.error, key); ws.close(); return; }
    const keep = wanted(); if (keep && !matchesSearch(m, keep)) return;   // the search connection hears every ship: keep only possible matches
    st.status.messages++; st.status.lastMessage = new Date().toISOString(); st.buf.push(m);
  };
  ws.onerror = () => { c.state = "error"; c.error ??= "connection error"; };
  ws.onclose = () => {
    if (c.ws !== ws) return;                                // replaced or closed on purpose
    c.ws = undefined; flush();
    if (c.state !== "error") { c.state = "error"; c.error = "connection closed"; }
    c.retryAt = Date.now() + c.backoff; c.backoff = Math.min(MAX_BACKOFF_MS, c.backoff * 2); c.failedSig = c.sig; c.sig = "";
  };
}
/** Search terms: upper-case names and IMO numbers. A ship matches when its IMO is one of them or its name shares the first word and starts the same. */
function matchesSearch(m: AisMsg, terms: Set<string>): boolean {
  if (m.kind !== "static") return false;
  const name = (m.info.name ?? "").toUpperCase().replace(/[^A-Z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  for (const t of terms) { if (/^\d{7}$/.test(t) ? m.info.imo === t : name === t || name.startsWith(t + " ") || t.startsWith(name + " ")) return true; }
  return false;
}

/** Called every minute: opens, rebuilds or closes each connection to match what is tracked and looked for. */
export function reconcile(now = Date.now()) {
  const st = S(), key = aisKey(), s = load(), want = watchList(s), seeks = seekList(s, now);
  st.status.mmsis = want; st.status.searching = seeks.length;
  if (!key) { close(st.conns.track); close(st.conns.search); st.conns.track.state = st.conns.search.state = "idle"; st.status.state = "off"; return; }
  st.status.state = "idle";
  const t = st.conns.track, tsig = want.join(",");
  if (!want.length) { close(t); t.state = "idle"; t.error = undefined; }
  else if (!(t.ws && t.sig === tsig) && !(now < t.retryAt && !t.ws && t.failedSig === tsig)) {   // a new set connects at once; the same set waits out its backoff
    close(t); open("track", key, subscription(key, want), tsig, () => null); }
  const q = st.conns.search, terms = new Set(seeks.flatMap((v) => [v.seek!.name, v.seek!.imo].filter(Boolean) as string[])), qsig = [...terms].sort().join(",");
  if (!terms.size) { close(q); q.state = "idle"; q.error = undefined; }
  else if (!(q.ws && q.sig === qsig) && !(now < q.retryAt && !q.ws && q.failedSig === qsig)) { close(q); open("search", key, searchSubscription(key), qsig, () => terms); }
}

/** Starts the feed once per server process. Safe to call again (for example right after /track). */
export function startAis() {
  const st = S();
  if (!st.status.started) {
    st.status.started = true;
    st.timers.push(setInterval(flush, FLUSH_MS), setInterval(() => reconcile(), RECHECK_MS));
    for (const t of st.timers) (t as { unref?: () => void }).unref?.();
  }
  reconcile();
}
