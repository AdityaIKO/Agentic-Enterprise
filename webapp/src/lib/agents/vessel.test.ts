import "../content/test-env";
import { test } from "node:test";
import assert from "node:assert/strict";
import { transact, load } from "../store";
import { decide } from "../governance";
import { parseAis, parseTrack, track, untrack, applyAis, position, watchList, buyerUpdate, trackText, aisTime, parseWatch, watchVessel, type AisMsg, type VesselTrack } from "./vessel";
import { trackHealth } from "./vessel-health";
import { findPort, nm, onRoute, routesFor, placeOf, PORTS } from "./ports";
import { subscription, searchSubscription } from "../ops/ais";
import { vesselFromBl } from "./blcheck";
import { healthChecks } from "./reliability";

// Sample messages in aisstream.io's message format (made up for the test: no real vessel, MMSI or B/L).
const MMSI = "563099001";
const t0 = Date.parse("2026-12-01T00:00:00Z"), H = 3600000;
const pos = (lat: number, lon: number, h: number, sog: number, nav = 0) => ({ MessageType: "PositionReport", MetaData: { MMSI: Number(MMSI), ShipName: "TEST VESSEL   ", latitude: lat, longitude: lon, time_utc: new Date(t0 + h * H).toISOString().replace("T", " ").replace("Z", "000 +0000 UTC") }, Message: { PositionReport: { Sog: sog, Cog: 300, TrueHeading: 300, NavigationalStatus: nav, Latitude: lat, Longitude: lon, UserID: Number(MMSI) } } });
const stat = { MessageType: "ShipStaticData", MetaData: { MMSI: Number(MMSI), ShipName: "TEST VESSEL", time_utc: "2026-12-01 06:00:00.0 +0000 UTC" }, Message: { ShipStaticData: { ImoNumber: 9000001, Name: "TEST VESSEL", Destination: "DEHAM", Eta: { Month: 1, Day: 9, Hour: 6, Minute: 0 } } } };
const feed = (...m: unknown[]) => m.map((x) => parseAis(x)!).filter(Boolean) as AisMsg[];
const pending = () => load().proposals.filter((p) => p.status === "pending" && p.action.type === "vessel_update");

test("aisstream messages are read into positions, static data and errors; junk is ignored", () => {
  assert.equal(aisTime("2026-12-01 03:14:07.123456 +0000 UTC"), "2026-12-01T03:14:07.000Z");
  const p = parseAis(pos(-6.1, 106.88, 0, 0, 5)); assert.ok(p && p.kind === "position");
  if (p?.kind === "position") { assert.equal(p.mmsi, MMSI); assert.equal(p.name, "TEST VESSEL"); assert.equal(p.fix.nav, 5); assert.equal(p.fix.at, new Date(t0).toISOString()); }
  const s = parseAis(stat); assert.ok(s && s.kind === "static");
  if (s?.kind === "static") { assert.equal(s.info.imo, "9000001"); assert.equal(s.info.destination, "DEHAM"); assert.equal(s.info.etaReported, "2027-01-09T06:00:00.000Z", "the crew gives no year: the next 9 January"); }
  assert.deepEqual(parseAis({ error: "Api Key Is Not Valid" }), { kind: "error", error: "Api Key Is Not Valid" });
  assert.equal(parseAis(pos(0, 0, 1, 5)), null, "0,0 is the AIS 'no position' value");
  assert.equal(parseAis(pos(95, 10, 1, 5)), null);
  assert.equal(parseAis({ MessageType: "PositionReport", MetaData: { MMSI: 12 } }), null);
  assert.equal(parseAis("hello"), null);
});

test("/track reads order, vessel, MMSI or IMO and B/L number", () => {
  assert.deepEqual(parseTrack("SO-2402 MV Baltic Star 563099001 BL-77"), { orderId: "SO-2402", vessel: "MV Baltic Star", mmsi: "563099001", bl: "BL-77" });
  assert.deepEqual(parseTrack("so-2402 Baltic Star IMO9074729"), { orderId: "SO-2402", vessel: "Baltic Star", imo: "9074729" });
  assert.ok("error" in parseTrack("MV Baltic Star 563099001"));
  assert.ok("error" in parseTrack("SO-2402 MV Baltic Star"));
  assert.ok("error" in parseTrack("SO-2402 563099001"));
});

test("ports and routes: names in free text, distances and progress along the route", () => {
  assert.equal(findPort("HAMBURG, GERMANY")?.name, "Hamburg"); assert.equal(findPort("Jakarta, Indonesia")?.name, "Tanjung Priok"); assert.equal(findPort("Callao"), undefined);
  assert.ok(Math.abs(nm(PORTS[0], findPort("Hamburg")!) - 5800) < 300, "great circle Jakarta to Hamburg is about 5,800 nm");
  const [suez, cape] = routesFor(PORTS[0], findPort("Hamburg")!);
  assert.equal(suez.name, "via Suez"); assert.equal(cape.name, "via the Cape of Good Hope");
  const at = onRoute({ lat: 10.6, lon: 60 }, suez); assert.ok(at.offNm < 150 && at.passed.includes("dondra") && !at.passed.includes("bab"));
  const total = onRoute(PORTS[0], suez).toGoNm; assert.ok(total > 8500 && total < 9800, `Jakarta to Hamburg via Suez (about 9,100 nm on real routes) ${total} nm`);
  assert.ok(onRoute(PORTS[0], cape).toGoNm > total + 2500, "the Cape is the long way");
  assert.match(placeOf({ lat: -6.1, lon: 106.9 }), /Tanjung Priok/); assert.match(placeOf({ lat: 20, lon: 38.5 }), /Red Sea/);
});

test("a voyage: departure, Suez, near and arrival each give one proposal; nothing changes before approval", () => {
  const v0 = transact((s) => track(s, { orderId: "SO-2402", vessel: "MV Baltic Star", mmsi: MMSI, bl: "BL-77" }, "owner", t0));
  assert.equal(v0.phase, "waiting"); assert.deepEqual(watchList(load()), [MMSI]);
  assert.ok(!load().audit.at(-1)!.detail.includes("BL-77"), "the B/L number stays out of the audit text");

  transact((s) => applyAis(s, feed(pos(-6.08, 106.9, 1, 0, 5), stat), t0 + 1 * H));
  assert.equal(load().vessels!["SH-01"].phase, "in_port"); assert.equal(pending().length, 0); assert.equal(load().vessels!["SH-01"].info?.imo, "9000001");

  transact((s) => applyAis(s, feed(pos(-5.2, 106.2, 6, 14.5), pos(-4.4, 105.9, 9, 14.8)), t0 + 9 * H));
  let p = pending(); assert.equal(p.length, 1); assert.match(p[0].title, /left the load port/);
  assert.equal((p[0].action.data as any).to, "sailed");
  assert.equal(load().shipments[0].status, "docs", "status waits for the owner");
  for (const t of [p[0].detail!, p[0].summary]) { assert.ok(!t.includes("BL-77"), "no B/L number to the buyer"); assert.ok(!/1136|USD/.test(t), "no price"); }
  transact((s) => decide(s, p[0].id, "approved"));
  assert.equal(load().shipments[0].status, "sailed"); assert.equal(load().orders.find((o) => o.id === "SO-2402")!.status, "shipped");

  transact((s) => applyAis(s, feed(pos(10.6, 60.0, 200, 15), pos(11.0, 58.0, 208, 15.2)), t0 + 208 * H));
  assert.equal(pending().length, 0, "passing Sri Lanka is not a buyer update");
  const s1 = load(), v1 = s1.vessels!["SH-01"], o = s1.orders.find((x) => x.id === "SO-2402")!;
  const e = position(v1, o, s1.shipments[0], t0 + 209 * H)!;
  assert.equal(e.route, "via Suez"); assert.ok(!e.stale && e.etaAis); assert.equal(e.etaAlt, undefined, "west of Sri Lanka it is clearly not going round the Cape");
  const days = (Date.parse(e.etaAis!) - (t0 + 208 * H)) / (24 * H); assert.ok(days > 14 && days < 22, `about 17 days to go, got ${days.toFixed(1)}`);
  assert.match(trackText(s1, v1, t0 + 209 * H), /Carrier ETA .* Rough ETA from AIS/);

  transact((s) => applyAis(s, feed(pos(31.6, 32.2, 330, 14), pos(32.4, 30.5, 336, 15)), t0 + 336 * H));
  p = pending(); assert.equal(p.length, 1); assert.match(p[0].title, /passed the Suez Canal/); assert.equal((p[0].action.data as any).to, undefined);

  transact((s) => applyAis(s, feed(pos(53.9, 7.0, 620, 13)), t0 + 620 * H));
  p = pending(); assert.equal(p.length, 1, "the newer update replaced the Suez one"); assert.match(p[0].title, /nm from Hamburg/);
  assert.match(load().proposals.find((x) => /Suez/.test(x.title))!.reason!.text!, /newer position/);

  transact((s) => applyAis(s, feed(pos(53.54, 9.95, 640, 0.2, 5)), t0 + 640 * H));
  const arr = pending().find((x) => /arrived/.test(x.title))!; assert.equal((arr.action.data as any).to, "arrived");
  transact((s) => decide(s, arr.id, "approved")); assert.equal(load().shipments[0].status, "arrived");
  assert.deepEqual(watchList(load()), [], "arrived ships are no longer subscribed");

  transact((s) => applyAis(s, feed(pos(53.54, 9.95, 650, 0, 5)), t0 + 650 * H));
  assert.equal(pending().filter((x) => /arrived/.test(x.title)).length, 0, "each milestone once");
});

test("no fresh signal: last seen, never a guessed position; Division 7 notes a 48 h silence", () => {
  const s = load(), v = s.vessels!["SH-01"]; v.phase = "at_sea";
  const o = s.orders.find((x) => x.id === "SO-2402")!, p = position(v, o, s.shipments[0], t0 + 700 * H)!;
  assert.ok(p.stale); assert.match(p.note[0], /last seen/);
  const h = trackHealth(s, t0 + 700 * H); assert.equal(h.live, 1); assert.equal(h.silent.length, 1);
  const f = healthChecks(s, { scheduler: true, bots: {}, env: { AISSTREAM_API_KEY: "x" }, now: t0 + 700 * H, ais: { state: "connected" } });
  assert.ok(f.some((x) => x.key.startsWith("7.1:ais-silent") && x.level === "info"));
  const off = healthChecks(s, { scheduler: true, bots: {}, env: {}, now: t0 + 700 * H });
  assert.ok(off.some((x) => x.key === "7.1:ais-off"));
  const down = healthChecks(s, { scheduler: true, bots: {}, env: { AISSTREAM_API_KEY: "x" }, now: t0 + 700 * H, ais: { state: "error", error: "connection closed" } });
  assert.ok(down.some((x) => x.key === "7.1:ais-down" && x.level === "warn"));
});

test("off the known route or round the Cape: said plainly", () => {
  const s = load(), v: VesselTrack = { ...s.vessels!["SH-01"], fixes: [], passed: [], milestones: [], phase: "at_sea" };
  const o = s.orders.find((x) => x.id === "SO-2402")!;
  v.last = { lat: 10, lon: 150, at: new Date(t0).toISOString(), sog: 14 }; v.fixes = [v.last];
  const far = position(v, o, s.shipments[0], t0)!; assert.ok(far.offRoute && !far.etaAis);
  v.last = { lat: -34.0, lon: 17.0, at: new Date(t0).toISOString(), sog: 14 }; v.fixes = [{ lat: -20, lon: 50, at: new Date(t0 - 100 * H).toISOString(), sog: 14 }, v.last];
  const cape = position(v, o, s.shipments[0], t0)!; assert.equal(cape.route, "via the Cape of Good Hope"); assert.ok(cape.etaAis);
  assert.match(buyerUpdate(o, v, { key: "passed:good_hope", what: "passed the Cape of Good Hope" }, cape), /Hookah Supply GmbH/);
});

test("the subscription carries the key, a box and MMSIs only; untrack stops it", () => {
  const sub = subscription("k", [MMSI]);
  assert.deepEqual(Object.keys(sub).sort(), ["APIKey", "BoundingBoxes", "FilterMessageTypes", "FiltersShipMMSI"]);
  assert.deepEqual(sub.FiltersShipMMSI, [MMSI]); assert.ok(!JSON.stringify(sub).includes("BL-77"));
  assert.equal(transact((s) => untrack(s, "SO-2402")), true); assert.equal(load().vessels?.["SH-01"], undefined);
  assert.throws(() => transact((s) => track(s, { orderId: "SO-2401", vessel: "X", mmsi: MMSI })), /no shipment/);
});

test("the AIS client: subscribes to tracked MMSIs, reads binary frames, keeps the key out of errors, closes when nothing is tracked", async () => {
  const ais = await import("../ops/ais");
  const sent: string[] = [], made: Fake[] = [];
  class Fake { binaryType = ""; onopen?: () => void; onmessage?: (e: { data: unknown }) => void; onerror?: () => void; onclose?: () => void; closed = false;
    constructor(public url: string) { made.push(this); setTimeout(() => this.onopen?.(), 0); }
    send(x: string) { sent.push(x); } close() { this.closed = true; setTimeout(() => this.onclose?.(), 0); } }
  const real = globalThis.WebSocket; (globalThis as any).WebSocket = Fake; process.env.AISSTREAM_API_KEY = "secret-key-123";
  try {
    transact((s) => track(s, { orderId: "SO-2402", vessel: "MV Baltic Star", mmsi: MMSI }, "owner", Date.now()));
    ais.reconcile(); await new Promise((r) => setTimeout(r, 5));
    assert.equal(made[0].url, ais.AIS_URL); assert.equal(ais.aisStatus().state, "connected");
    const sub = JSON.parse(sent[0]); assert.deepEqual(sub.FiltersShipMMSI, [MMSI]); assert.equal(sub.APIKey, "secret-key-123");
    const now = new Date(); const frame = new TextEncoder().encode(JSON.stringify({ ...pos(-6.08, 106.9, 0, 0, 5), MetaData: { ...pos(-6.08, 106.9, 0, 0, 5).MetaData, time_utc: now.toISOString().replace("T", " ").replace("Z", " +0000 UTC") } })).buffer;
    made[0].onmessage!({ data: frame }); assert.equal(ais.aisStatus().messages, 1);
    made[0].onmessage!({ data: JSON.stringify({ error: "bad key secret-key-123" }) });
    assert.equal(ais.aisStatus().state, "error"); assert.ok(!ais.aisStatus().error!.includes("secret-key-123"), "the key never shows in an error");
    await new Promise((r) => setTimeout(r, 5));
    assert.equal(load().vessels!["SH-01"].last?.lat, -6.08, "buffered positions are written when the connection closes");
    transact((s) => untrack(s, "SO-2402")); ais.reconcile(); assert.equal(ais.aisStatus().state, "idle");
    delete process.env.AISSTREAM_API_KEY; ais.reconcile(); assert.equal(ais.aisStatus().state, "off");
  } finally { (globalThis as any).WebSocket = real; delete process.env.AISSTREAM_API_KEY; }
});

test("watch a ship by its number alone: positions and ETA, no order, no cards; bad numbers refused", () => {
  assert.deepEqual(parseWatch("563099001"), { mmsi: "563099001" });
  assert.deepEqual(parseWatch("IMO 9074729 MV Baltic Star to Mersin"), { imo: "9074729", vessel: "MV Baltic Star", dest: "Mersin" });
  assert.deepEqual(parseWatch("MV Baltic Star 563099001 to Jeddah"), { mmsi: "563099001", vessel: "MV Baltic Star", dest: "Jeddah" });
  assert.match((parseWatch("9000001") as { error: string }).error, /check digit/);
  assert.match((parseWatch("123456789") as { error: string }).error, /MMSI/);
  assert.deepEqual(parseWatch("MSC AMEERA III to Jeddah"), { vessel: "MSC AMEERA III", dest: "Jeddah" }); assert.ok("error" in parseWatch("12 x"));
  const before = load().proposals.length;
  const v = transact((s) => watchVessel(s, { mmsi: MMSI, dest: "Mersin" }));
  assert.equal(v.vessel, `MMSI ${MMSI}`); assert.ok(watchList(load()).includes(MMSI));
  transact((s) => applyAis(s, feed(pos(-6.08, 106.9, 0, 0, 5), pos(-5.2, 106.2, 6, 14.5), pos(10.6, 60.0, 200, 15)), t0 + 200 * H));
  const w = load().vessels![`W-${MMSI}`]; assert.equal(w.vessel, "TEST VESSEL", "the ship's own name once it reports it");
  assert.equal(load().proposals.length, before, "no cards for a watched ship");
  const t = trackText(load(), w, t0 + 201 * H); assert.match(t, /^Watching · TEST VESSEL/); assert.match(t, /Rough ETA from AIS .* via Suez/);
  assert.equal(transact((s) => untrack(s, MMSI)), true); assert.equal(load().vessels![`W-${MMSI}`], undefined);
});

test("a name or IMO is matched to the MMSI from the ship's own broadcast; near names are offered; a 30-minute search ends plainly", () => {
  // Sample voyage broadcasts in aisstream's format. MSC AMEERA III's public numbers: IMO 9346017, MMSI 636022078.
  const st = (mmsi: number, name: string, imo: number, dest = "IDSRG") => ({ MessageType: "ShipStaticData", MetaData: { MMSI: mmsi, ShipName: name, time_utc: "2026-12-01 01:00:00.0 +0000 UTC" }, Message: { ShipStaticData: { ImoNumber: imo, Name: name, Destination: dest, Eta: { Month: 12, Day: 3, Hour: 8, Minute: 0 } } } });
  const now = t0;
  const v = transact((s) => watchVessel(s, { vessel: "MSC AMEERA" }, "owner", now));
  assert.equal(v.mmsi, undefined); assert.equal(v.seek!.name, "MSC AMEERA");
  assert.match(trackText(load(), load().vessels!["W-MSC-AMEERA"], now), /Looking for it/);
  transact((s) => applyAis(s, feed(st(636022078, "MSC AMEERA III", 9346017), st(111222333, "OTHER SHIP", 9074729)), now + 5 * 60000));
  const w = load().vessels!["W-MSC-AMEERA"]; assert.equal(w.mmsi, undefined, "a different name is not linked by guess");
  assert.deepEqual(w.seek!.candidates.map((c) => c.mmsi), ["636022078"], "but it is offered");
  assert.match(trackText(load(), w, now + 6 * 60000), /MSC AMEERA III \(MMSI 636022078\)/);
  assert.match(trackText(load(), w, now + 31 * 60000), /Not heard in 30 minutes.*send the MMSI of the right one/);

  const x = transact((s) => watchVessel(s, { vessel: "MSC AMEERA III", dest: "Jeddah" }, "owner", now));
  assert.equal(x.seek!.name, "MSC AMEERA III");
  transact((s) => applyAis(s, feed(st(636022078, "MSC AMEERA III", 9346017)), now + 60000));
  const y = load().vessels!["W-636022078"]; assert.ok(y, "moved to its MMSI"); assert.equal(y.imo, "9346017"); assert.equal(y.seek, undefined); assert.equal(y.dest, "Jeddah");
  assert.ok(watchList(load()).includes("636022078")); assert.equal(load().vessels!["W-MSC-AMEERA-III"], undefined);

  transact((s) => watchVessel(s, { imo: "9074729" }, "owner", now));
  transact((s) => applyAis(s, feed(st(232000111, "SOME NAME", 9074729)), now + 60000));
  assert.equal(load().vessels!["W-232000111"]?.imo, "9074729", "an IMO alone is enough");
  for (const id of ["636022078", "232000111", "MSC AMEERA"]) assert.equal(transact((s) => untrack(s, id)), true, id);
  assert.deepEqual(Object.keys(searchSubscription("k")).sort(), ["APIKey", "BoundingBoxes", "FilterMessageTypes"]);
});

test("an old B/L with no order: the vessel, IMO and port of discharge are read to watch the ship", () => {
  const r = vesselFromBl("BILL OF LADING\nB/L No: TST000111\nVessel / Voy: MSC AMEERA III / FA612A\nIMO No: 9346017\nPort of Loading: SEMARANG, INDONESIA\nPort of Discharge: JEDDAH, SAUDI ARABIA");
  assert.deepEqual(r, { vessel: "MSC AMEERA III", imo: "9346017", dest: "Jeddah", blNo: "TST000111" });
  assert.equal(vesselFromBl("Ocean Vessel: MV KOTA BAHAGIA V. 123N\nPort of discharge: Busan").vessel, "MV KOTA BAHAGIA");
});

test("the search connection hears every ship but keeps only possible matches, and closes once the ship is found", async () => {
  const ais = await import("../ops/ais");
  const made: any[] = [];
  class Fake { binaryType = ""; onopen?: () => void; onmessage?: (e: { data: unknown }) => void; onerror?: () => void; onclose?: () => void; sent: string[] = [];
    constructor(public url: string) { made.push(this); setTimeout(() => this.onopen?.(), 0); } send(x: string) { this.sent.push(x); } close() { setTimeout(() => this.onclose?.(), 0); } }
  const real = globalThis.WebSocket; (globalThis as any).WebSocket = Fake; process.env.AISSTREAM_API_KEY = "k2";
  const st = (mmsi: number, name: string, imo: number) => JSON.stringify({ MessageType: "ShipStaticData", MetaData: { MMSI: mmsi, ShipName: name, time_utc: new Date().toISOString().replace("T", " ").replace("Z", " +0000 UTC") }, Message: { ShipStaticData: { ImoNumber: imo, Name: name } } });
  try {
    transact((s) => watchVessel(s, { vessel: "MSC AMEERA III" }));
    ais.reconcile(); await new Promise((r) => setTimeout(r, 5));
    assert.equal(made.length, 1); const sub = JSON.parse(made[0].sent[0]); assert.equal(sub.FiltersShipMMSI, undefined); assert.deepEqual(sub.FilterMessageTypes, ["ShipStaticData"]);
    const n0 = ais.aisStatus().messages;
    made[0].onmessage({ data: st(111222333, "OTHER SHIP", 9074729) }); assert.equal(ais.aisStatus().messages, n0, "other ships are dropped");
    made[0].onmessage({ data: st(636022078, "MSC AMEERA III", 9346017) }); assert.equal(ais.aisStatus().messages, n0 + 1);
    made[0].onclose(); await new Promise((r) => setTimeout(r, 5));       // a dropped connection writes what it heard
    assert.equal(load().vessels!["W-636022078"]?.mmsi, "636022078");
    ais.reconcile(); await new Promise((r) => setTimeout(r, 5));
    assert.equal(made.length, 2, "now a tracking connection for that MMSI"); assert.deepEqual(JSON.parse(made[1].sent[0]).FiltersShipMMSI, ["636022078"]);
    transact((s) => untrack(s, "636022078")); ais.reconcile();
  } finally { (globalThis as any).WebSocket = real; delete process.env.AISSTREAM_API_KEY; }
});
