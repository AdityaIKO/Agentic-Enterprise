"use client";
/** 3D office: a read-only picture of recorded app state. It never approves, sends or changes anything (approve / reject stays on Today).
 *  All movement rules live in src/lib/office (pure, tested). This file only draws what that logic says. */
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { AGENTS, ZONES, FLOOR, OWNER, OWNER_ROOM, OWNER_DOOR, APPROVAL_DESK, APPROVAL_TRAY, MEETING_TABLE, COFFEE_BACK, COFFEE_BAR, COFFEE_STOOLS, SOFA, LOUNGE_TABLE, LOUNGE_RUG, BOARD, PLANTS, DIR_ANGLE, actionLabel, agentForActor, type Rect } from "@/lib/office/layout";
import { liftBubbles } from "@/lib/office/screen";
import { AskBox } from "@/components/OfficeControls";
import { createSim, step, applyDirective, anyBusy, carriedIds, type Activity } from "@/lib/office/sim";
import { mergeDelta, type OfficeView, type Delta } from "@/lib/office/feed";
import { buildBeats, dayWindow, scheduleReplay, trayAt, agentPanel, PANEL_IDS, type Beat } from "@/lib/office/timeline";

/** What the page shows: the masked view of the store (see lib/office/feed.ts). It arrives with the page and is then kept current by the live feed. */
export type OfficeSnapshot = OfficeView;

// Neutral base with two accents: orange for things waiting for the owner, teal for speech.
const C = { floor: "#efe6d6", slab: "#d9cfbf", wall: "#faf8f4", trim: "#e7e0d4", wood: "#d8b98f", walnut: "#8b5e3c", white: "#ffffff", grey: "#c7cbd1", dark: "#4a5059", rugA: "#e2ddd4", rugB: "#d9dee4", glass: "#b9d9e8", sky: "#d9edf8", plant: "#5fa777", pot: "#f1ede6", accent: "#ff6b35", accent2: "#14b8a6", ink: "#1f2430", label: "#8a8f98" };
const SKIN = ["#f6d2b0", "#e0ac69", "#c68642", "#8d5524", "#ffdbac"];
const HAIR = ["#2b2118", "#5a3825", "#111111", "#b55239", "#6b6f76"];
const SHIRT = ["#3d5a80", "#f4f1ea", "#6b705c", "#b08968", "#495057", "#84a59d", "#e9c46a", "#9aa5b1"];
const CAM_DIR = new THREE.Vector3(1, 0.82, 1).normalize();     // isometric-style corner view
const REPLAY_N = 6;                                            // how many recent recorded beats are acted out when nothing new arrives
const REPLAY_S = 30, REPLAY_SPEED = 3;                         // the day replay: 30 seconds, people move three times as fast
const ACTIVITY: Record<Activity, string> = { desk: "at its desk", coffee: "at the coffee bar", meeting: "at the meeting table", visiting: "with a colleague", lounge: "in the lounge", delivering: "taking a document to the owner", talking: "talking" };
const FONT = 'ui-sans-serif, system-ui, "Segoe UI", Roboto, Arial, sans-serif';

const mat = (color: THREE.ColorRepresentation) => new THREE.MeshLambertMaterial({ color });
function box(w: number, h: number, d: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, shadow = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color)); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; return m;
}
function cyl(rt: number, rb: number, h: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, seg = 20) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat(color)); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m;
}
const rectBox = (r: Rect, h: number, color: string, y: number, shadow = true) => box(r.x1 - r.x0, h, r.z1 - r.z0, color, (r.x0 + r.x1) / 2, y, (r.z0 + r.z1) / 2, shadow);
function canvasTexture(c: HTMLCanvasElement) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }

function pillTexture(text: string, o: { font?: number; color?: string; bg?: string; border?: string } = {}) {
  const font = o.font ?? 44, pad = 16, c = document.createElement("canvas"), g = c.getContext("2d")!, f = `700 ${font}px ${FONT}`;
  g.font = f; c.width = Math.ceil(g.measureText(text).width + pad * 2); c.height = Math.ceil(font * 1.25 + pad * 2);
  if (o.bg) { g.fillStyle = o.bg; g.beginPath(); g.roundRect(2, 2, c.width - 4, c.height - 4, 26); g.fill(); if (o.border) { g.strokeStyle = o.border; g.lineWidth = 3; g.stroke(); } }
  g.font = f; g.fillStyle = o.color ?? C.ink; g.textBaseline = "middle"; g.textAlign = "center"; g.fillText(text, c.width / 2, c.height / 2 + 2);
  return { tex: canvasTexture(c), aspect: c.width / c.height };
}
function floorLabel(text: string, height: number, color: string) {
  const { tex, aspect } = pillTexture(text, { font: 64, color });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(height * aspect, height), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })); m.rotation.x = -Math.PI / 2; return m;
}
function nameTag(text: string, dark = false) {
  const { tex, aspect } = pillTexture(text, dark ? { bg: C.ink, color: "#fff" } : { bg: "#ffffff", color: C.ink, border: "#d5d8dd" });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false })); s.scale.set(0.54 * aspect, 0.54, 1); s.renderOrder = 10; return s;
}
/** Speech bubble: white, teal outline, small tail. Text is wrapped to short lines. */
function bubbleSprite(text: string) {
  const words = text.split(/\s+/), lines: string[] = []; let cur = "";
  for (const w of words) { if ((cur + " " + w).trim().length > 24 && cur) { lines.push(cur); cur = w; } else cur = (cur + " " + w).trim(); } if (cur) lines.push(cur);
  const font = 40, pad = 22, tail = 20, c = document.createElement("canvas"), g = c.getContext("2d")!, f = `600 ${font}px ${FONT}`;
  g.font = f; c.width = Math.ceil(Math.max(...lines.map((l) => g.measureText(l).width)) + pad * 2); c.height = Math.ceil(lines.length * font * 1.22 + pad * 2 + tail);
  const h = c.height - tail; g.fillStyle = "#fff"; g.strokeStyle = C.accent2; g.lineWidth = 5; g.lineJoin = "round";
  g.beginPath(); g.roundRect(3, 3, c.width - 6, h - 6, 24); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(c.width / 2 - 14, h - 5); g.lineTo(c.width / 2, h + tail - 4); g.lineTo(c.width / 2 + 14, h - 5); g.closePath(); g.fill(); g.stroke();
  g.fillRect(c.width / 2 - 12, h - 9, 24, 6);
  g.font = f; g.fillStyle = C.ink; g.textBaseline = "middle"; g.textAlign = "center"; lines.forEach((l, i) => g.fillText(l, c.width / 2, pad + font * 1.22 * (i + 0.5)));
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTexture(c), depthTest: false })), H = 0.46 * lines.length + 0.62; s.scale.set((H * c.width) / c.height, H, 1); s.center.set(0.5, 0); s.renderOrder = 20; return s;
}

function woodFloorTexture() {
  const c = document.createElement("canvas"); c.width = c.height = 512; const g = c.getContext("2d")!; g.fillStyle = C.floor; g.fillRect(0, 0, 512, 512);
  for (let r = 0; r < 8; r++) { g.fillStyle = r % 2 ? "rgba(140,110,70,0.05)" : "rgba(255,255,255,0.10)"; g.fillRect(0, r * 64, 512, 64); g.fillStyle = "rgba(120,95,60,0.22)"; g.fillRect(0, r * 64, 512, 2); const off = (r * 151) % 256; g.fillRect(off, r * 64, 2, 64); g.fillRect((off + 256) % 512, r * 64, 2, 64); }
  const t = canvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(7.5, 5); return t;
}

function buildDesk() {
  const g = new THREE.Group();      // local frame: the agent stands at -z and looks towards +z
  g.add(box(2.2, 0.08, 1.0, C.wood, 0, 1.05, 0), box(0.08, 1.0, 0.7, C.white, -0.9, 0.5, 0), box(0.08, 1.0, 0.7, C.white, 0.9, 0.5, 0), box(1.8, 0.06, 0.06, C.white, 0, 0.75, 0.2));
  g.add(box(0.08, 0.3, 0.08, C.dark, 0, 1.24, 0.3), box(0.95, 0.56, 0.05, C.dark, 0, 1.62, 0.3));
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.87, 0.48), new THREE.MeshBasicMaterial({ color: "#e8f4fb" })); scr.position.set(0, 1.62, 0.272); scr.rotation.y = Math.PI; g.add(scr);
  g.add(box(0.6, 0.03, 0.2, C.grey, 0, 1.105, -0.2, false));
  return g;
}
function buildPlant(big = true) {
  const g = new THREE.Group(); g.add(cyl(0.3, 0.24, 0.5, C.pot, 0, 0.25, 0));
  for (const [x, y, z, r] of big ? [[0, 1.0, 0, 0.5], [0.22, 1.45, 0.1, 0.34], [-0.2, 1.35, -0.12, 0.3]] : [[0, 0.7, 0, 0.3]]) { const l = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), mat(C.plant)); l.position.set(x, y, z); l.castShadow = true; g.add(l); }
  return g;
}
function buildPendant(x: number, z: number, y = 3.5) {
  const g = new THREE.Group(); g.add(cyl(0.012, 0.012, 2.4, C.dark, 0, 1.35, 0, 6)); const shade = cyl(0.12, 0.36, 0.3, "#d2ad74", 0, 0, 0); g.add(shade);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), new THREE.MeshBasicMaterial({ color: "#fff3c4" })); bulb.position.y = -0.14; g.add(bulb); g.position.set(x, y, z);
  g.traverse((o) => { o.castShadow = false; }); return g;
}
function glassPane(w: number, h: number, d: number, x: number, z: number) {
  const g = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: C.glass, transparent: true, opacity: 0.2, depthWrite: false })); m.position.set(x, h / 2, z); g.add(m);
  g.add(box(w, 0.07, d + 0.03, C.dark, x, h, z, false), box(w, 0.05, d + 0.03, C.grey, x, 0.03, z, false)); return g;
}

interface Person { group: THREE.Group; legs: THREE.Mesh[]; arms: THREE.Mesh[]; doc: THREE.Mesh; tagW: number; tagH: number }
/** A small blocky person; the model looks towards +z. `i` only varies skin, hair and shirt. */
function buildPerson(i: number, id: string, name: string, owner = false): Person {
  const g = new THREE.Group(), skin = SKIN[i % SKIN.length], hair = HAIR[(i * 3 + 1) % HAIR.length], shirt = owner ? "#22304a" : SHIRT[(i * 5 + 2) % SHIRT.length];
  const limb = (r: number, h: number, color: string, x: number, y: number) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 12).translate(0, -h / 2, 0), mat(color)); m.position.set(x, y, 0); m.castShadow = true; g.add(m); return m; };
  const legs = [limb(0.11, 0.55, "#2b2d42", -0.15, 0.62), limb(0.11, 0.55, "#2b2d42", 0.15, 0.62)];
  g.add(cyl(0.3, 0.34, 0.72, shirt, 0, 0.98, 0));
  const arms = [limb(0.085, 0.55, shirt, -0.41, 1.3), limb(0.085, 0.55, shirt, 0.41, 1.3)];
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.33, 24, 18), mat(skin)); head.position.y = 1.68; head.castShadow = true; g.add(head);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.35, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2.1), mat(hair)); cap.position.set(0, 1.72, -0.03); g.add(cap);
  for (const x of [-0.12, 0.12]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), new THREE.MeshBasicMaterial({ color: "#111" })); e.position.set(x, 1.69, 0.305); g.add(e); }
  if (owner) g.add(box(0.1, 0.34, 0.02, C.accent, 0, 1.12, 0.33, false));                    // tie
  const doc = box(0.34, 0.44, 0.03, "#fff", 0, 1.12, 0.42, false); (doc.material as THREE.MeshLambertMaterial).color.set("#fff"); doc.add(box(0.34, 0.09, 0.035, C.accent, 0, 0.175, 0, false)); doc.rotation.x = -0.5; doc.visible = false; g.add(doc);
  const tag = nameTag(name, owner); tag.position.y = 2.5; g.add(tag);
  g.scale.setScalar(1.12); g.userData.actorId = id; return { group: g, legs, arms, doc, tagW: tag.scale.x * 1.12, tagH: tag.scale.y * 1.12 };
}

/** Mission board: few lines, large type, so it reads from the default camera. Shows action types, never proposal titles (titles can contain prices). */
function drawBoard(c: HTMLCanvasElement, s: OfficeSnapshot) {
  const g = c.getContext("2d")!, Wd = c.width, H = c.height, pending = s.proposals.filter((p) => p.status === "pending"), n = pending.length; g.fillStyle = "#fff"; g.fillRect(0, 0, Wd, H);
  const fit = (t: string, w: number) => { let str = t; while (g.measureText(str).width > w && str.length > 4) str = str.slice(0, -2); return str === t ? t : str + "…"; };
  g.textBaseline = "alphabetic"; g.textAlign = "left"; g.fillStyle = C.ink; g.font = `800 70px ${FONT}`; g.fillText("MISSION BOARD", 56, 96);
  g.font = `500 36px ${FONT}`; g.fillStyle = C.label; g.textAlign = "right"; g.fillText(`Recorded data, read-only  ·  app date ${s.today}`, Wd - 56, 92); g.textAlign = "left";
  g.fillStyle = "#e3e5e8"; g.fillRect(56, 124, Wd - 112, 4); g.fillRect(800, 160, 4, H - 200);
  g.font = `800 250px ${FONT}`; g.fillStyle = n ? C.accent : C.ink; g.fillText(String(n), 56, 380); const nw = g.measureText(String(n)).width;
  g.font = `700 50px ${FONT}`; g.fillStyle = C.ink; g.fillText("waiting for", 86 + nw, 290); g.fillText("the owner", 86 + nw, 352);
  g.font = `500 44px ${FONT}`; g.fillStyle = C.dark; pending.slice(0, 2).forEach((p, i) => g.fillText(fit(`${actionLabel(p.type)}  ·  ${agentForActor(p.agent)?.name ?? p.agent}`, 700), 56, 468 + i * 58));
  if (!n) g.fillText("Nothing to decide right now", 56, 468);
  g.font = `700 40px ${FONT}`; g.fillStyle = C.label; g.fillText("LATEST RECORDED EVENTS", 850, 200);
  const ev = s.events.slice(-3).reverse(); g.font = `700 74px ${FONT}`;          // three large rows read from the default camera; more would not
  ev.forEach((e, i) => { g.fillStyle = C.label; g.fillText(hhmm(e.t), 850, 300 + i * 96); g.fillStyle = C.ink; g.fillText(fit(e.type.replace(/[._]/g, " "), Wd - 1150), 1080, 300 + i * 96); });
  if (!ev.length) { g.fillStyle = C.ink; g.fillText("No events recorded yet", 850, 300); }
  g.font = `500 36px ${FONT}`; g.fillStyle = C.label; g.textAlign = "right"; g.fillText(`${s.eventsTotal} events  ·  ${s.auditTotal} audit entries  ·  ${s.proposals.length - n} proposals decided`, Wd - 56, H - 30); g.textAlign = "left";
}
const hhmm = (iso: string) => { const d = new Date(iso); return isNaN(d.getTime()) ? "--:--" : d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }); };
const dayMon = (iso: string) => { const d = new Date(iso); return isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }); };

interface SceneApi { reset: () => void; setSnap: (s: OfficeSnapshot) => void; setPaused: (p: boolean) => void; select: (id: string | null) => void; startReplay: () => boolean; stopReplay: () => void; activity: (id: string) => string }
interface ReplayState { p: number; clock: number; from: number; to: number }

export default function OfficeScene({ snap }: { snap: OfficeSnapshot }) {
  const host = useRef<HTMLDivElement>(null), api = useRef<SceneApi | null>(null), first = useRef(snap), router = useRouter();
  const [now, setNow] = useState<Date | null>(null), [caption, setCaption] = useState("Agents wander until a recorded event is acted out."), [paused, setPaused] = useState(false);
  const [selected, setSelected] = useState<string | null>(null), [collapsed, setCollapsed] = useState(false), [replay, setReplay] = useState<ReplayState | null>(null);
  const hooks = useRef({ setCaption, setSelected, setReplay });

  // The view starts as what the page was rendered with and is then kept current by the live feed (server-sent events).
  const [view, setView] = useState<OfficeView>(snap), [conn, setConn] = useState<"connecting" | "live" | "reconnecting">("connecting");
  const feed = useRef({ cursor: snap.cursor, status: "connecting" as string, deltas: 0, view: snap });
  feed.current.view = view; feed.current.status = conn;
  useEffect(() => { setNow(new Date()); const a = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(a); }, []);
  // Fallback: while the feed is not live, re-read the whole page data every 8 seconds, as before.
  useEffect(() => { if (conn === "live") return; const b = setInterval(() => router.refresh(), 8000); return () => clearInterval(b); }, [conn, router]);
  useEffect(() => { setView((v) => (snap.rev > v.rev || snap.auditTotal < v.auditTotal ? snap : v)); }, [snap]);                   // a re-read wins only when it is newer (or the data was reset)
  useEffect(() => {
    let es: EventSource | null = null, retry: ReturnType<typeof setTimeout> | undefined, gone = false, last = Date.now();
    const open = () => {
      last = Date.now(); es = new EventSource(`/api/office/stream?since=${encodeURIComponent(feed.current.view.cursor)}`);
      es.onopen = () => { last = Date.now(); setConn("live"); };
      es.addEventListener("ping", () => { last = Date.now(); });
      es.addEventListener("delta", (m) => { last = Date.now(); const d = JSON.parse((m as MessageEvent).data) as Delta; feed.current.deltas++; setView((v) => mergeDelta(v, d)); });
      es.onerror = () => { setConn("reconnecting"); if (es && es.readyState === EventSource.CLOSED && !gone) { es.close(); clearTimeout(retry); retry = setTimeout(open, 3000); } };   // otherwise the browser reconnects by itself and sends Last-Event-ID
    };
    open();
    // A stream can go silent without closing (a proxy, a sleeping laptop, a server that vanished). The server pings every 5 s; 12 s of silence counts as dropped.
    const watchdog = setInterval(() => { if (Date.now() - last > 12000 && !gone) { setConn("reconnecting"); es?.close(); open(); } }, 2000);
    return () => { gone = true; clearTimeout(retry); clearInterval(watchdog); es?.close(); };
  }, []);
  useEffect(() => { api.current?.setSnap(view); }, [view]);
  useEffect(() => { api.current?.setPaused(paused); }, [paused]);
  useEffect(() => { api.current?.select(selected); }, [selected]);

  useEffect(() => {
    const ui = hooks.current, feedRef = feed, playedKeys: string[] = [];
    const el = host.current!; const Wd = () => el.clientWidth, Hh = () => el.clientHeight;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); renderer.setSize(Wd(), Hh()); renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight("#ffffff", "#e9e4da", 1.75));
    const sun = new THREE.DirectionalLight("#fff6e5", 1.55); sun.position.set(12, 30, 8); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 80 }); sun.shadow.bias = -0.0005; scene.add(sun);

    // floor plate (cutaway model): slab, wood floor, two back walls with windows
    const fw = FLOOR.x1 - FLOOR.x0, fd = FLOOR.z1 - FLOOR.z0;
    scene.add(box(fw + 0.6, 0.7, fd + 0.6, C.slab, -0.15, -0.36, -0.15, false));
    const wood = new THREE.Mesh(new THREE.PlaneGeometry(fw, fd), new THREE.MeshLambertMaterial({ map: woodFloorTexture() })); wood.rotation.x = -Math.PI / 2; wood.receiveShadow = true; scene.add(wood);
    const WH = 4.4; scene.add(box(fw + 0.3, WH, 0.3, C.wall, -0.15, WH / 2, FLOOR.z0 - 0.15), box(0.3, WH, fd, C.wall, FLOOR.x0 - 0.15, WH / 2, 0));
    scene.add(box(fw + 0.36, 0.1, 0.36, C.trim, -0.15, WH + 0.05, FLOOR.z0 - 0.15, false), box(0.36, 0.1, fd, C.trim, FLOOR.x0 - 0.15, WH + 0.05, 0, false));
    const pane = new THREE.MeshBasicMaterial({ color: C.sky });
    const windowZ = (x0: number, x1: number) => { const w = x1 - x0, m = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.8), pane); m.position.set((x0 + x1) / 2, 2.2, FLOOR.z0 + 0.012); scene.add(m, box(w + 0.16, 0.08, 0.1, C.white, (x0 + x1) / 2, 3.14, FLOOR.z0 + 0.03, false), box(w + 0.16, 0.1, 0.16, C.white, (x0 + x1) / 2, 1.28, FLOOR.z0 + 0.05, false), box(0.07, 1.8, 0.06, C.white, (x0 + x1) / 2, 2.2, FLOOR.z0 + 0.03, false)); };
    const windowX = (z0: number, z1: number) => { const w = z1 - z0, m = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.8), pane); m.rotation.y = Math.PI / 2; m.position.set(FLOOR.x0 + 0.012, 2.2, (z0 + z1) / 2); scene.add(m, box(0.1, 0.08, w + 0.16, C.white, FLOOR.x0 + 0.03, 3.14, (z0 + z1) / 2, false), box(0.16, 0.1, w + 0.16, C.white, FLOOR.x0 + 0.05, 1.28, (z0 + z1) / 2, false), box(0.06, 1.8, 0.07, C.white, FLOOR.x0 + 0.03, 2.2, (z0 + z1) / 2, false)); };
    windowZ(-14.1, -9.5); windowZ(5.7, 9.7); windowX(-6.4, -2.2); windowX(-1.2, 3.0); windowX(4.0, 8.2);

    // division markers: a rug and a floor label, nothing else
    ZONES.forEach((z, i) => {
      if (z.id === "orchestrator") { const r = cyl(2.35, 2.35, 0.03, C.rugB, (z.x0 + z.x1) / 2, 0.02, (z.z0 + z.z1) / 2, 48); r.castShadow = false; scene.add(r); }
      else scene.add(rectBox(z, 0.03, i % 2 ? C.rugB : C.rugA, 0.02, false));
      const l = floorLabel(z.name.toUpperCase(), 0.46, C.label); l.position.set((z.x0 + z.x1) / 2, 0.045, z.z1 - 0.42); scene.add(l);
    });

    // desks
    AGENTS.forEach((a, i) => { const d = buildDesk(); d.position.set(a.desk.x, 0, a.desk.z); d.rotation.y = DIR_ANGLE[a.desk.dir]; if (i % 3 === 0) { const p = buildPlant(false); p.scale.setScalar(0.5); p.position.set(0.85, 1.09, 0.2); d.add(p); } else d.add(cyl(0.07, 0.06, 0.14, i % 3 === 1 ? C.accent2 : C.white, -0.8, 1.16, -0.15, 12)); scene.add(d); });

    // meeting table with pendant lights
    const mt = MEETING_TABLE, mx = (mt.x0 + mt.x1) / 2, mz = (mt.z0 + mt.z1) / 2;
    scene.add(rectBox(mt, 0.09, C.wood, 0.98), box(0.12, 0.94, 0.12, C.white, mt.x0 + 0.5, 0.47, mz), box(0.12, 0.94, 0.12, C.white, mt.x1 - 0.5, 0.47, mz), box(0.5, 0.03, 0.36, C.grey, mx - 0.8, 1.04, mz + 0.1, false), box(0.3, 0.02, 0.42, C.white, mx + 0.7, 1.035, mz - 0.1, false));
    scene.add(cyl(0.16, 0.12, 0.22, C.pot, mx, 1.13, mz, 14));          // no pendant lights here: they would hang in front of the mission board

    // coffee bar: back counter on the wall with the espresso machine and a shelf, bar counter with stools, pendant lights
    const cb = COFFEE_BACK, bar = COFFEE_BAR, cx = (cb.x0 + cb.x1) / 2, cz = (cb.z0 + cb.z1) / 2, bx0 = (bar.x0 + bar.x1) / 2, bz0 = (bar.z0 + bar.z1) / 2;
    scene.add(rectBox(cb, 0.9, C.white, 0.45), rectBox({ ...cb, x0: cb.x0 - 0.04, x1: cb.x1 + 0.04, z1: cb.z1 + 0.04 }, 0.06, C.wood, 0.93));
    scene.add(box(0.8, 0.55, 0.5, C.dark, cx - 0.9, 1.24, cz), box(0.7, 0.08, 0.52, C.grey, cx - 0.9, 1.55, cz, false), box(0.12, 0.2, 0.1, C.grey, cx - 1.1, 1.1, cz + 0.28, false), box(0.12, 0.2, 0.1, C.grey, cx - 0.7, 1.1, cz + 0.28, false), box(0.3, 0.4, 0.3, C.dark, cx + 0.1, 1.16, cz), cyl(0.1, 0.14, 0.2, C.grey, cx + 0.1, 1.46, cz, 12));
    for (let k = 0; k < 5; k++) scene.add(cyl(0.065, 0.055, 0.12, k % 2 ? C.white : C.accent2, cx + 0.7 + k * 0.22, 1.02, cz + 0.05, 12));
    scene.add(box(3.4, 0.06, 0.3, C.wood, cx, 2.3, FLOOR.z0 + 0.16, false), box(3.4, 0.06, 0.3, C.wood, cx, 2.95, FLOOR.z0 + 0.16, false));
    for (let k = 0; k < 7; k++) scene.add(box(0.2, 0.3, 0.18, [C.grey, C.pot, C.walnut][k % 3], cx - 1.4 + k * 0.46, 2.48, FLOOR.z0 + 0.16, false), cyl(0.07, 0.07, 0.24, [C.accent2, C.white, C.dark][k % 3], cx - 1.3 + k * 0.44, 3.1, FLOOR.z0 + 0.16, 10));
    scene.add(rectBox({ ...bar, x0: bar.x0 + 0.08, x1: bar.x1 - 0.08, z0: bar.z0 + 0.08, z1: bar.z1 - 0.12 }, 1.05, C.white, 0.525), rectBox({ ...bar, z1: bar.z1 + 0.12 }, 0.07, C.wood, 1.085), box(bar.x1 - bar.x0 - 0.3, 0.05, 0.05, C.grey, bx0, 0.28, bar.z1 + 0.02, false));
    scene.add(box(0.3, 0.02, 0.4, C.white, bx0 - 0.9, 1.13, bz0, false), cyl(0.07, 0.06, 0.13, C.white, bx0 + 0.3, 1.18, bz0, 12));
    const barPlant = buildPlant(false); barPlant.scale.setScalar(0.5); barPlant.position.set(bar.x1 - 0.35, 1.12, bz0); scene.add(barPlant);
    for (const s of COFFEE_STOOLS) scene.add(cyl(0.24, 0.24, 0.07, C.wood, s.seat.x, 0.8, s.seat.z, 20), cyl(0.035, 0.035, 0.78, C.dark, s.seat.x, 0.39, s.seat.z, 8), cyl(0.2, 0.2, 0.03, C.dark, s.seat.x, 0.02, s.seat.z, 16), cyl(0.17, 0.17, 0.025, C.grey, s.seat.x, 0.3, s.seat.z, 16));
    for (const dx of [-1.1, 0, 1.1]) scene.add(buildPendant(bx0 + dx, bz0, 3.1));
    const cl = floorLabel("COFFEE BAR", 0.4, C.label); cl.position.set(bx0, 0.03, -5.1); scene.add(cl);

    // lounge corner
    scene.add(rectBox(LOUNGE_RUG, 0.03, C.rugB, 0.02, false), rectBox(SOFA, 0.45, "#aab2bd", 0.3), box(0.26, 0.75, SOFA.z1 - SOFA.z0, "#9aa3af", SOFA.x0 + 0.13, 0.7, (SOFA.z0 + SOFA.z1) / 2));
    scene.add(box(0.5, 0.26, 0.6, C.accent2, SOFA.x0 + 0.55, 0.66, SOFA.z0 + 0.55), box(0.5, 0.26, 0.6, C.accent, SOFA.x0 + 0.55, 0.66, SOFA.z1 - 0.55));
    scene.add(cyl(0.55, 0.55, 0.07, C.wood, (LOUNGE_TABLE.x0 + LOUNGE_TABLE.x1) / 2, 0.45, (LOUNGE_TABLE.z0 + LOUNGE_TABLE.z1) / 2, 28), cyl(0.06, 0.06, 0.42, C.white, (LOUNGE_TABLE.x0 + LOUNGE_TABLE.x1) / 2, 0.21, (LOUNGE_TABLE.z0 + LOUNGE_TABLE.z1) / 2, 10));
    scene.add(cyl(0.03, 0.03, 1.9, C.dark, -14.3, 0.95, 5.5, 8), cyl(0.16, 0.3, 0.36, "#f3e9d2", -14.3, 2.0, 5.5));
    const ll = floorLabel("LOUNGE", 0.4, C.label); ll.position.set((LOUNGE_RUG.x0 + LOUNGE_RUG.x1) / 2 + 0.6, 0.045, LOUNGE_RUG.z1 - 0.4); scene.add(ll);
    PLANTS.forEach((p) => { const pl = buildPlant(); pl.position.set(p.x, 0, p.z); scene.add(pl); });
    scene.add(buildPendant(-1.5, 0.4, 3.6), buildPendant(-10, -5, 3.6), buildPendant(-10, 1, 3.6), buildPendant(8, -5.5, 3.6), buildPendant(10.1, 0.3, 3.6));

    // owner's room: the only enclosed space, glass walls, door facing the office
    const o = OWNER_ROOM, GH = 2.7;
    scene.add(rectBox({ x0: o.x0 + 0.5, z0: o.z0 + 0.5, x1: o.x1 - 0.5, z1: o.z1 - 0.5 }, 0.03, "#d8cdbb", 0.02, false));
    scene.add(glassPane(OWNER_DOOR.x0 - o.x0, GH, 0.1, (o.x0 + OWNER_DOOR.x0) / 2, o.z0), glassPane(o.x1 - OWNER_DOOR.x1, GH, 0.1, (OWNER_DOOR.x1 + o.x1) / 2, o.z0), glassPane(0.1, GH, o.z1 - o.z0, o.x0, (o.z0 + o.z1) / 2), glassPane(o.x1 - o.x0, GH, 0.1, (o.x0 + o.x1) / 2, o.z1 - 0.05), glassPane(0.1, GH, o.z1 - o.z0, o.x1 - 0.05, (o.z0 + o.z1) / 2));
    scene.add(box(0.08, GH, 0.14, C.dark, OWNER_DOOR.x0, GH / 2, o.z0, false), box(0.08, GH, 0.14, C.dark, OWNER_DOOR.x1, GH / 2, o.z0, false), box(OWNER_DOOR.x1 - OWNER_DOOR.x0, 0.07, 0.13, C.dark, (OWNER_DOOR.x0 + OWNER_DOOR.x1) / 2, GH, o.z0, false));
    const ad = APPROVAL_DESK, ax = (ad.x0 + ad.x1) / 2, az = (ad.z0 + ad.z1) / 2;
    scene.add(rectBox(ad, 0.1, C.walnut, 1.0), box(0.1, 0.95, 1.0, C.dark, ad.x0 + 0.35, 0.475, az), box(0.1, 0.95, 1.0, C.dark, ad.x1 - 0.35, 0.475, az), box(0.9, 0.5, 0.05, C.dark, ax + 0.6, 1.5, az + 0.35), box(0.08, 0.25, 0.08, C.dark, ax + 0.6, 1.17, az + 0.35));
    scene.add(box(0.2, 0.3, 0.2, C.accent, ad.x1 - 0.4, 1.2, az - 0.2), buildPlant().translateX(14.1).translateZ(9.1), buildPendant(ax, az, 3.3));
    const ol = floorLabel("OWNER'S ROOM", 0.46, C.label); ol.position.set(10.6, 0.045, o.z1 - 0.6); scene.add(ol);
    const al = floorLabel("APPROVAL DESK", 0.36, C.walnut); al.position.set(ax, 0.045, ad.z1 + 0.45); scene.add(al);
    const tray = new THREE.Group(); tray.position.set(APPROVAL_TRAY.x, 1.05, APPROVAL_TRAY.z); scene.add(tray);

    // mission board on the back wall, and a wall clock on the left wall
    const bc = document.createElement("canvas"); bc.width = 2180; bc.height = 600; const btex = canvasTexture(bc);
    const bw = BOARD.x1 - BOARD.x0, bh = BOARD.y1 - BOARD.y0, bx = (BOARD.x0 + BOARD.x1) / 2, by = (BOARD.y0 + BOARD.y1) / 2;
    const board = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), new THREE.MeshBasicMaterial({ map: btex })); board.position.set(bx, by, FLOOR.z0 + 0.09); scene.add(board, box(bw + 0.24, bh + 0.24, 0.08, C.dark, bx, by, FLOOR.z0 + 0.04, false));
    const clock = new THREE.Group(); clock.position.set(FLOOR.x0 + 0.04, 2.55, -8.3); const face = cyl(0.62, 0.62, 0.06, C.white, 0, 0, 0, 40); face.rotation.z = Math.PI / 2; const rim = cyl(0.68, 0.68, 0.04, C.dark, -0.01, 0, 0, 40); rim.rotation.z = Math.PI / 2; clock.add(rim, face);
    const hand = (len: number, w: number, color: string) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.03, len, w).translate(0, len / 2 - 0.05, 0), new THREE.MeshBasicMaterial({ color })); m.position.x = 0.05; clock.add(m); return m; };
    const hHand = hand(0.36, 0.07, C.ink), mHand = hand(0.52, 0.045, C.ink), sHand = hand(0.54, 0.02, C.accent); scene.add(clock);

    // people
    let sim = createSim(7); const people = new Map<string, Person>();
    AGENTS.forEach((a, i) => { const p = buildPerson(i, a.id, a.name); people.set(a.id, p); scene.add(p.group); });
    const own = buildPerson(2, OWNER.id, OWNER.name, true); people.set(OWNER.id, own); scene.add(own.group);
    const snapPeople = () => { for (const [id, p] of people) { const a = sim.actors[id]; p.group.position.set(a.x, 0, a.z); p.group.rotation.y = a.facing; } }; snapPeople();
    const bubbles = new Map<number, THREE.Sprite>(), tmp = new THREE.Vector3(), camUp = new THREE.Vector3();
    const clearBubbles = () => { for (const [id, s] of bubbles) { scene.remove(s); s.material.map?.dispose(); s.material.dispose(); bubbles.delete(id); } };
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.06, 8, 48), new THREE.MeshBasicMaterial({ color: C.accent })); ring.rotation.x = Math.PI / 2; ring.visible = false; scene.add(ring);
    let selectedId: string | null = null;

    // recorded state: board, tray, and the queue of recorded beats (proposals and events) to act out
    let cur = first.current, started = false, lastStart = -99, lastEnd = 0, trayN = -1, pendingIds = new Set<string>();
    const seen = new Set<string>(); let recent: Beat[] = [];
    /** Beats waiting to be acted out. `again` marks a repeat of something already shown; new records always go first. */
    let queue: { beat: Beat; again: boolean }[] = [];
    const drawTray = () => {
      if (sim.tray.length === trayN) return; trayN = sim.tray.length;
      for (const c of [...tray.children]) { tray.remove(c); (c as THREE.Mesh).geometry.dispose(); }
      tray.add(box(0.62, 0.05, 0.8, C.grey, 0, 0.03, 0, false)); const n = Math.min(trayN, 12);
      for (let k = 0; k < n; k++) tray.add(box(0.5, 0.03, 0.68, k === n - 1 ? C.accent : k % 2 ? "#fff" : "#f6efe0", (k % 3) * 0.02, 0.075 + k * 0.035, ((k * 7) % 3) * 0.015, false));
    };
    const setSnap = (s: OfficeSnapshot) => {
      cur = s; drawBoard(bc, s); btex.needsUpdate = true; pendingIds = new Set(s.proposals.filter((p) => p.status === "pending").map((p) => p.id));
      const beats = buildBeats(s); recent = beats.slice(-REPLAY_N);
      const fresh = beats.filter((b) => !seen.has(b.key)); fresh.forEach((b) => seen.add(b.key));
      if (mode === "live" && fresh.length) queue = [...queue.filter((q) => !q.again), ...(started ? fresh : fresh.slice(-REPLAY_N)).map((beat) => ({ beat, again: false }))];       // first load: act out only the latest few; new records push repeats out of the queue
      started = true;
    };
    const docIds = (b: Beat) => b.directives.flatMap((d) => ((d.kind === "deliver" || d.kind === "tray") && d.proposalId ? [d.proposalId] : []));
    /** Live view: the tray holds exactly the pending proposals, except documents that are still being carried or are about to be. */
    const reconcileTray = () => {
      const coming = new Set([...queue.flatMap((q) => docIds(q.beat)), ...carriedIds(sim)]);
      sim.tray = sim.tray.filter((id) => pendingIds.has(id)); for (const id of pendingIds) if (!sim.tray.includes(id) && !coming.has(id)) sim.tray.push(id);
    };
    const when = (b: Beat) => { const iso = new Date(b.t).toISOString(); return `${dayMon(iso)} ${hhmm(iso)}`; };
    const play = ({ beat: b, again }: { beat: Beat; again: boolean }) => { if (!again) playedKeys.push(b.key); b.directives.forEach((d) => applyDirective(sim, d)); lastStart = sim.t; ui.setCaption(`${again ? "Recorded earlier, shown again" : "Recorded"}: ${b.label}, ${when(b)}`); };

    // day replay: the latest active day from the proposals, the event log and the audit log, in 30 seconds
    const frac = () => Math.min(1, Math.max(0, (tau - 0.5) / (REPLAY_S - 2.5)));          // same mapping as scheduleReplay, so the clock and the scenes agree
    let mode: "live" | "replay" = "live", tau = 0, si = 0, lastProg = -1, plan: { at: number; beat: Beat }[] = [], win = { from: 0, to: 0 };
    const endReplay = (text: string) => { mode = "live"; sim.wander = true; queue = []; lastStart = sim.t; lastEnd = sim.t; ui.setReplay(null); ui.setCaption(text); };
    const startReplay = () => {
      const w = dayWindow(buildBeats(cur, { audit: true }), new Date().getTimezoneOffset()); if (!w) { ui.setCaption("Nothing recorded yet, so there is no day to replay."); return false; }
      sim = createSim(7); sim.wander = false; sim.tray = trayAt(cur.proposals, w.from); clearBubbles(); snapPeople(); queue = []; trayN = -1;
      plan = scheduleReplay(w.beats, w.from, w.to, REPLAY_S); win = w; tau = 0; si = 0; lastProg = -1; mode = "replay";
      ui.setCaption(`Replay of ${dayMon(new Date(w.from).toISOString())}: ${w.beats.length} recorded items in ${REPLAY_S} seconds`); return true;
    };
    setSnap(cur);

    // camera: orthographic, isometric-style, framed tightly on the floor plate; limited orbit and zoom
    const target = new THREE.Vector3(0, 1.85, 0); const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
    const fit = () => { const a = Wd() / Hh(), half = Math.max(11.5, 18.7 / a); camera.left = -half * a; camera.right = half * a; camera.top = half; camera.bottom = -half; camera.updateProjectionMatrix(); renderer.setSize(Wd(), Hh()); };
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.minZoom = 0.7; controls.maxZoom = 3.5; controls.minPolarAngle = Math.PI * 0.18; controls.maxPolarAngle = Math.PI * 0.4;
    controls.minAzimuthAngle = Math.PI * 0.05; controls.maxAzimuthAngle = Math.PI * 0.45; controls.screenSpacePanning = true;
    const place = () => { camera.position.copy(target).addScaledVector(CAM_DIR, 80); camera.zoom = 1; controls.target.copy(target); camera.updateProjectionMatrix(); };
    const reset = () => {
      controls.enableDamping = false; controls.update();          // spend any leftover drag momentum first, or the view drifts after a reset
      place(); controls.update(); controls.enableDamping = true;
    };
    fit(); reset();

    // click a person (a click, not a drag) to open the details panel; click empty floor to close it
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(); let down: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY }; };
    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) { down = null; return; } down = null;
      const r = renderer.domElement.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera);
      let o: THREE.Object3D | null = ray.intersectObjects([...people.values()].map((p) => p.group), true)[0]?.object ?? null;
      while (o && !o.userData.actorId) o = o.parent;
      ui.setSelected(o ? (o.userData.actorId as string) : null);
    };
    renderer.domElement.addEventListener("pointerdown", onDown); renderer.domElement.addEventListener("pointerup", onUp);

    let isPaused = false;
    api.current = { reset, setSnap, setPaused: (p) => { isPaused = p; }, select: (id) => { selectedId = id; }, startReplay, stopReplay: () => { if (mode === "replay") endReplay("Replay stopped. Back to the live view."); },
      activity: (id) => { const a = sim.actors[id]; return a ? (a.moving ? `walking (${ACTIVITY[a.activity]})` : ACTIVITY[a.activity]) : ""; } };

    const timer = new THREE.Clock(); let raf = 0, acc = 0;
    const loop = () => {
      const dt = Math.min(timer.getDelta(), 0.5);
      if (!isPaused) {
        acc += dt * (mode === "replay" ? REPLAY_SPEED : 1); while (acc >= 0.05) { step(sim, 0.05); acc -= 0.05; }
        if (mode === "replay") {
          tau += dt;
          while (si < plan.length && plan[si].at <= tau) { const b = plan[si++].beat; b.directives.forEach((d) => applyDirective(sim, d)); ui.setCaption(`Replay ${hhmm(new Date(b.t).toISOString())}: ${b.label}`); }
          if (tau - lastProg > 0.2) { lastProg = tau; const p = Math.min(1, tau / REPLAY_S); ui.setReplay({ p, clock: win.from + (win.to - win.from) * frac(), from: win.from, to: win.to }); }
          if (tau >= REPLAY_S) endReplay("Replay finished. Back to the live view.");
        } else {
          reconcileTray();
          const busy = anyBusy(sim); if (busy) lastEnd = sim.t;
          if (queue.length && sim.t > 1.5 && (!busy || sim.t - lastStart > 30) && sim.t - lastStart > 2.5) play(queue.shift()!);
          else if (!queue.length && !busy && sim.t - lastEnd > 12 && recent.length) queue = recent.map((beat) => ({ beat, again: true }));
          else if (!queue.length && !busy && sim.t - lastEnd > 3 && sim.t - lastEnd < 3.1) ui.setCaption("Agents wander until the next recorded item is acted out.");
        }
      }
      drawTray();
      for (const [id, p] of people) {
        const a = sim.actors[id], g = p.group, swing = a.moving ? Math.sin(sim.t * 11 + id.length) * 0.6 : 0;
        g.position.set(a.x, a.seated ? 0.16 : a.moving ? Math.abs(Math.sin(sim.t * 11 + id.length)) * 0.05 : 0, a.z);
        const diff = Math.atan2(Math.sin(a.facing - g.rotation.y), Math.cos(a.facing - g.rotation.y)); g.rotation.y += diff * Math.min(1, dt * 10);
        p.legs[0].rotation.x = a.seated ? -1.25 : swing; p.legs[1].rotation.x = a.seated ? -1.25 : -swing; p.arms[0].rotation.x = a.carrying ? -1.1 : -swing * 0.8; p.arms[1].rotation.x = a.carrying ? -1.1 : swing * 0.8; p.doc.visible = a.carrying;
      }
      const sel = selectedId ? sim.actors[selectedId] : null; ring.visible = !!sel; if (sel) ring.position.set(sel.x, 0.08, sel.z);
      const live = new Set(sim.bubbles.map((b) => b.id));
      for (const [id, s] of bubbles) if (!live.has(id)) { scene.remove(s); s.material.map?.dispose(); s.material.dispose(); bubbles.delete(id); }
      for (const b of sim.bubbles) if (!bubbles.has(b.id)) { const s = bubbleSprite(b.text); bubbles.set(b.id, s); scene.add(s); }
      // keep bubbles off other people's name tags and off each other (screen space; the rule itself is pure, in screen.ts)
      const hw = camera.right / camera.zoom, hh2 = camera.top / camera.zoom, scr = (x: number, y: number, z: number) => { tmp.set(x, y, z).project(camera); return { x: tmp.x * hw, y: tmp.y * hh2 }; };
      const tagBoxes = [...people].map(([id, p]) => ({ owner: id, ...scr(sim.actors[id].x, 2.8, sim.actors[id].z), w: p.tagW, h: p.tagH }));
      const lifts = liftBubbles(sim.bubbles.map((b) => { const a = sim.actors[b.actor], s = bubbles.get(b.id)!; return { id: b.id, owner: b.actor, ...scr(a.x, 3.2, a.z), w: s.scale.x, h: s.scale.y }; }), tagBoxes);
      camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
      for (const b of sim.bubbles) { const a = sim.actors[b.actor]; bubbles.get(b.id)!.position.set(a.x, 3.2, a.z).addScaledVector(camUp, lifts[b.id] ?? 0); }
      const d = mode === "replay" ? new Date(win.from + (win.to - win.from) * frac()) : new Date(), hr = d.getHours() % 12, mn = d.getMinutes(), sc = d.getSeconds();
      hHand.rotation.x = -((hr + mn / 60) / 12) * Math.PI * 2; mHand.rotation.x = -((mn + sc / 60) / 60) * Math.PI * 2; sHand.rotation.x = -(sc / 60) * Math.PI * 2;
      controls.update(); renderer.render(scene, camera); raf = requestAnimationFrame(loop);
    };
    loop();
    const ro = new ResizeObserver(fit); ro.observe(el);
    /** Read-only debugging aid for automated checks: reports where things are. It cannot change anything. */
    const debug = () => {
      const px = (x: number, y: number, z: number) => { tmp.set(x, y, z).project(camera); const r = renderer.domElement.getBoundingClientRect(); return { x: r.left + ((tmp.x + 1) / 2) * r.width, y: r.top + ((1 - tmp.y) / 2) * r.height }; };
      return { feed: { status: feedRef.current.status, deltas: feedRef.current.deltas, cursor: feedRef.current.view.cursor, eventIds: feedRef.current.view.events.map((e) => e.id), proposals: feedRef.current.view.proposals.length, audit: feedRef.current.view.auditTotal }, played: playedKeys.slice(-200), t: sim.t, mode, paused: isPaused, tray: [...sim.tray], queued: queue.length, carried: carriedIds(sim), bubbles: sim.bubbles.map((b) => ({ actor: b.actor, text: b.text })),
        camera: { x: camera.position.x, y: camera.position.y, z: camera.position.z, zoom: camera.zoom, polar: controls.getPolarAngle(), azimuth: controls.getAzimuthalAngle(), target: { x: controls.target.x, y: controls.target.y, z: controls.target.z }, upY: camUp.set(0, 1, 0).applyQuaternion(camera.quaternion).y },
        actors: Object.fromEntries(Object.values(sim.actors).map((a) => [a.id, { x: a.x, z: a.z, moving: a.moving, seated: a.seated, carrying: a.carrying, busy: a.busy, activity: a.activity, facing: a.facing, shown: { x: people.get(a.id)!.group.position.x, z: people.get(a.id)!.group.position.z }, screen: px(a.x, 1.2, a.z) }])) };
    };
    (window as unknown as { __officeDebug?: typeof debug; __officeReady?: boolean }).__officeDebug = debug;
    (window as unknown as { __officeReady?: boolean }).__officeReady = true;
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); controls.dispose(); api.current = null;
      renderer.domElement.removeEventListener("pointerdown", onDown); renderer.domElement.removeEventListener("pointerup", onUp);
      scene.traverse((ob) => { const m = ob as THREE.Mesh; m.geometry?.dispose?.(); const mm = m.material as THREE.Material | THREE.Material[] | undefined; for (const x of Array.isArray(mm) ? mm : mm ? [mm] : []) { (x as THREE.MeshBasicMaterial).map?.dispose?.(); x.dispose(); } });
      renderer.dispose(); el.removeChild(renderer.domElement);
    };
  }, []);

  const shown = replay ? new Date(replay.clock) : now, hh = shown ? shown.getHours() : 0, mm = shown ? shown.getMinutes() : 0, ss = shown && !replay ? shown.getSeconds() : 0, rot = (deg: number) => `rotate(${deg} 24 24)`;
  const time = (d: Date) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const pendingN = view.proposals.filter((p) => p.status === "pending").length, panel = selected ? agentPanel(selected, view) : null;
  return (
    <div className="office">
      <div ref={host} className="office-canvas" />
      <div className="office-card office-clock">
        <svg width="48" height="48" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22" fill="#fff" stroke="#1f2430" strokeWidth="2" />
          <line x1="24" y1="24" x2="24" y2="12" stroke="#1f2430" strokeWidth="3" strokeLinecap="round" transform={rot(((hh % 12) + mm / 60) * 30)} />
          <line x1="24" y1="24" x2="24" y2="6" stroke="#1f2430" strokeWidth="2" strokeLinecap="round" transform={rot((mm + ss / 60) * 6)} />
          {!replay && <line x1="24" y1="24" x2="24" y2="5" stroke="#ff6b35" strokeWidth="1" transform={rot(ss * 6)} />}</svg>
        <div><b>{shown ? time(shown) : "--:--"}</b><span>{replay ? `Replay of ${shown!.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : shown ? shown.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : ""}</span></div>
      </div>
      <div className="office-card office-status">
        <div><b className={pendingN ? "hot" : ""}>{pendingN}</b> waiting for the owner</div>
        <span>Decide on Today. This page cannot approve.</span>
        <span className={`office-live ${conn}`} role="status"><i />{conn === "live" ? "Live" : conn === "reconnecting" ? "Reconnecting, re-reading every 8 s" : "Connecting"}</span>
      </div>
      {panel && (
        <div className={`office-card office-panel${collapsed ? " shut" : ""}`}>
          <div className="office-panel-head">
            <h4>{panel.name}</h4>
            {panel.tier !== "human" ? <b className={`tier ${panel.tier}`}>{panel.tier}</b> : <b className="tier">human</b>}
            <button className="office-x" aria-label={collapsed ? "Expand details" : "Collapse details"} aria-expanded={!collapsed} onClick={() => setCollapsed((c) => !c)}>{collapsed ? "▴" : "▾"}</button>
            <button className="office-x" aria-label="Close details" onClick={() => setSelected(null)}>×</button>
          </div>
          {!collapsed && (
            <div className="office-panel-body">
              <span>{panel.division === "Owner's room" ? panel.division : `${panel.division[0].toUpperCase()}${panel.division.slice(1)} division`}. {panel.role}</span>
              {panel.tier !== "human" && <span>{panel.tier === "approval" ? "Anything that commits the business becomes a proposal for the owner." : "Reads, drafts and scores without asking. Always logged."}</span>}
              {panel.actions.length > 0 && <p className="acts">{panel.actions.map((x) => <i key={x.action} className={`tier ${x.tier}`} title={x.tier === "hard_block" ? "hard block: never done by an agent" : x.tier}>{x.action.replace(/_/g, " ")}: {x.tier === "hard_block" ? "hard block" : x.tier}</i>)}</p>}
              <p className="counts">Proposals: <b>{panel.counts.pending}</b> pending, <b>{panel.counts.approved}</b> approved, <b>{panel.counts.rejected}</b> rejected</p>
              <h5>Last recorded actions</h5>
              {panel.last.length ? <ul className="log">{panel.last.map((l, i) => <li key={i}><i>{new Date(l.t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</i> {l.text}</li>)}</ul> : <span>Nothing recorded yet.</span>}
              <AskBox key={panel.id} agentId={panel.id} />
              <span>In the picture now: {api.current?.activity(panel.id) || "at its desk"} (animation, not a live status).</span>
            </div>
          )}
        </div>
      )}
      <div className="office-card office-hud">
        <button className="btn alt" onClick={() => api.current?.reset()}>Reset view</button>
        <button className="btn alt" onClick={() => setPaused((p) => !p)}>{paused ? "Play" : "Pause"}</button>
        <button className="btn alt" onClick={() => { if (replay) api.current?.stopReplay(); else { setPaused(false); api.current?.startReplay(); } }}>{replay ? "Stop replay" : "Replay day (30 s)"}</button>
        <select aria-label="Agent details" value={selected ?? ""} onChange={(e) => setSelected(e.target.value || null)}>
          <option value="">Agent details…</option>
          {PANEL_IDS.map((id) => <option key={id} value={id}>{id === OWNER.id ? OWNER.name : AGENTS.find((a) => a.id === id)!.name}</option>)}
        </select>
      </div>
      <div className="office-card office-caption">
        <b>{caption}</b>
        {replay && <div className="office-bar"><i style={{ width: `${replay.p * 100}%` }} /></div>}
        <span>{replay ? `${time(new Date(replay.from))} to ${time(new Date(replay.to))} of the latest active day, from the event log, proposals and audit log.` : "Animation of recorded data, not agents working live."}</span>
      </div>
    </div>
  );
}
