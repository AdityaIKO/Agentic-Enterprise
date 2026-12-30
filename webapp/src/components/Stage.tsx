"use client";
/** An office: the agents at their desks, each with what it does now. Two rooms (rooms.ts): the whole team on the first page, the content team in the studio. A
 *  light drawing: everything that never moves is one mesh, people sit still apart from head and hands, and nothing is drawn while the page is hidden or scrolled
 *  away. The states come from the server (lib/command/state.ts, lib/content/studio.ts). */
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Mood } from "@/lib/command/state";
import { ROOMS, type Hair } from "./rooms";

const HEAD_Y = 1.62, WOOD = "#c08a57", WORD: Record<Mood, string> = { working: "Working", waiting: "Waits for you", paused: "Paused", idle: "Idle" };
export interface Person { id: string; name: string; role: string; mood: Mood; note: string; href: string; more?: string[] /* what it does alone, what it asks first */ }
/** A number on the wall: with a bar (0..1), and in ember when it needs the owner. */
export interface Cell { n: string; label: string; bar?: number | null; hot?: boolean }

type Put = (g: THREE.BufferGeometry, color: string, x?: number, y?: number, z?: number, rx?: number, ry?: number, rz?: number) => void;
/** Collects geometry with one colour each into a single mesh. */
function batch() {
  const parts: THREE.BufferGeometry[] = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const put: Put = (g0, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const g = g0.index ? g0.toNonIndexed() : g0.clone(), n = g.attributes.position.count, c = new THREE.Color(color), col = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(col, i * 3);
    for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k);
    g.setAttribute("color", new THREE.BufferAttribute(col, 3)); g.applyMatrix4(m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), new THREE.Vector3(1, 1, 1))); parts.push(g); g0.dispose();
  };
  return { put, mesh: (mat: THREE.Material) => { const g = mergeGeometries(parts)!; parts.forEach((p) => p.dispose()); const o = new THREE.Mesh(g, mat); o.castShadow = o.receiveShadow = true; return o; } };
}
const box = (w: number, h: number, d: number, r = 0.04) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2) * 0.99), cyl = (a: number, b: number, h: number, n = 20) => new THREE.CylinderGeometry(a, b, h, n), ball = (r: number, n = 18) => new THREE.SphereGeometry(r, n, Math.round(n * 0.7)), pill = (r: number, l: number) => new THREE.CapsuleGeometry(r, l, 5, 12);
function rug(w: number, d: number) { const r = 0.35, s = new THREE.Shape(), x = w / 2, y = d / 2; s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y); s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y); return new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false, curveSegments: 6 }); }

function prop(put: Put, kind: string, x: number, y: number, z: number) {
  const at = (g: THREE.BufferGeometry, c: string, dx = 0, dy = 0, dz = 0, rx = 0, ry = 0, rz = 0) => put(g, c, x + dx, y + dy, z + dz, rx, ry, rz);
  switch (kind) {
    case "horn": at(cyl(0.2, 0.07, 0.34), "#ff6a2b", 0, 0.24, 0, 0, 0, -1.1); at(cyl(0.05, 0.05, 0.16), "#f6efe4", -0.2, 0.16, 0, 0, 0, -1.1); at(box(0.07, 0.18, 0.07), "#4a3f39", -0.05, 0.1, 0); break;
    case "camera": at(box(0.34, 0.24, 0.2), "#2b2725", 0, 0.62, 0, 0, -0.4, 0); at(cyl(0.09, 0.09, 0.16), "#8dbbd8", 0.05, 0.62, 0.15, Math.PI / 2, 0, 0.0); for (const a of [0, 2.1, 4.2]) at(cyl(0.016, 0.016, 0.62, 6), "#8b7d70", Math.sin(a) * 0.12, 0.27, Math.cos(a) * 0.12, Math.cos(a) * 0.4, 0, -Math.sin(a) * 0.4); break;
    case "sack": at(new THREE.SphereGeometry(0.27, 14, 10), "#d9b98a", 0, 0.24, 0); at(cyl(0.07, 0.13, 0.16), "#d9b98a", 0, 0.5, 0); at(cyl(0.085, 0.085, 0.04), "#ff6a2b", 0, 0.45, 0); break;
    case "container": at(box(0.95, 0.42, 0.42, 0.02), "#ff5a1f", 0, 0.23, 0, 0, 0.35, 0); for (let i = -3; i <= 3; i++) at(box(0.05, 0.38, 0.45, 0.01), "#d94510", i * 0.125 * Math.cos(0.35), 0.23, -i * 0.125 * Math.sin(0.35), 0, 0.35, 0); break;
    case "globe": at(ball(0.21), "#5aa6cf", 0, 0.36, 0); at(ball(0.12), "#8fc7a2", 0.1, 0.42, 0.09); at(ball(0.1), "#8fc7a2", -0.11, 0.3, 0.1); at(cyl(0.03, 0.13, 0.12), WOOD, 0, 0.07, 0); break;
    case "coins": for (let i = 0; i < 3; i++) for (let k = 0; k <= i; k++) at(cyl(0.1, 0.1, 0.045), k % 2 ? "#d9a92e" : "#f4c94c", (i - 1) * 0.23, 0.03 + k * 0.05, (i % 2) * 0.1); break;
    case "papers": for (let i = 0; i < 5; i++) at(box(0.34, 0.025, 0.44, 0.005), i % 2 ? "#e9e2d4" : "#ffffff", (i % 2) * 0.02, 0.02 + i * 0.027, 0, 0, i * 0.06 - 0.1, 0); at(box(0.12, 0.012, 0.12, 0.003), "#ff6a2b", 0.06, 0.16, 0.1); break;
    case "clipboard": at(box(0.34, 0.46, 0.03, 0.02), "#a86d3d", 0, 0.26, 0, -0.3, 0.2, 0); at(box(0.28, 0.36, 0.012, 0.005), "#fffaf0", 0.004, 0.25, 0.024, -0.3, 0.2, 0); at(box(0.12, 0.05, 0.05, 0.01), "#4a3f39", 0, 0.47, -0.04, -0.3, 0.2, 0); break;
    case "letters": for (let i = 0; i < 3; i++) { at(box(0.36, 0.03, 0.24, 0.005), "#fffaf0", i * 0.03, 0.025 + i * 0.04, i * 0.02, 0, 0.2 - i * 0.2, 0); } at(box(0.07, 0.012, 0.07, 0.003), "#ff6a2b", 0.1, 0.13, 0.05); break;
    case "drawer": at(box(0.4, 0.26, 0.3, 0.03), "#a86d3d", 0, 0.14, 0); for (let i = 0; i < 4; i++) at(box(0.3, 0.15, 0.02, 0.005), ["#ffffff", "#ffd9c4", "#ffffff", "#ffb591"][i], 0, 0.3, -0.09 + i * 0.06, -0.12, 0, 0); break;
    case "clock": at(cyl(0.18, 0.18, 0.07, 28), "#ff6a2b", 0, 0.22, 0, Math.PI / 2, 0, 0); at(cyl(0.15, 0.15, 0.075, 28), "#fffaf0", 0, 0.22, 0.004, Math.PI / 2, 0, 0); at(box(0.02, 0.11, 0.01, 0.003), "#2b2725", 0, 0.265, 0.045); at(box(0.08, 0.02, 0.01, 0.003), "#2b2725", 0.035, 0.22, 0.045); break;
    case "tag": at(box(0.3, 0.42, 0.04, 0.03), "#f4c94c", 0, 0.24, 0, -0.25, -0.25, 0.12); at(cyl(0.035, 0.035, 0.05), "#5d4c20", -0.015, 0.39, -0.035, Math.PI / 2 - 0.25, 0, 0); for (let i = 0; i < 2; i++) at(box(0.18, 0.03, 0.01, 0.003), "#7a5c13", 0.005, 0.26 - i * 0.08, 0.03 + i * 0.02, -0.25, -0.25, 0.12); break;
    case "bulb": at(ball(0.17), "#ffd98a", 0, 0.42, 0); at(cyl(0.075, 0.09, 0.14), "#8b7d70", 0, 0.22, 0); at(cyl(0.14, 0.16, 0.05), "#4a3f39", 0, 0.03, 0); at(cyl(0.02, 0.02, 0.12, 8), "#4a3f39", 0, 0.1, 0); break;
    case "lens": at(new THREE.TorusGeometry(0.16, 0.035, 10, 26), "#ff6a2b", 0, 0.3, 0, -0.35, 0.2, 0); at(cyl(0.15, 0.15, 0.015, 26), "#bfe1f2", 0, 0.3, 0, Math.PI / 2 - 0.35, 0, 0); at(cyl(0.03, 0.035, 0.26), "#4a3f39", 0.02, 0.07, 0.08, -0.35, 0, 0); break;
    case "clapper": at(box(0.46, 0.3, 0.05, 0.02), "#2b2725", 0, 0.2, 0, -0.2, -0.2, 0); at(box(0.46, 0.07, 0.05, 0.02), "#fffaf0", 0, 0.42, -0.03, -0.2, -0.2, 0.2); for (let i = 0; i < 3; i++) at(box(0.07, 0.075, 0.055, 0.005), "#2b2725", -0.14 + i * 0.14, 0.4 + i * 0.028, -0.025, -0.2, -0.2, 0.2); at(box(0.3, 0.03, 0.055, 0.005), "#ff6a2b", 0, 0.2, 0.012, -0.2, -0.2, 0); break;
    case "phone": at(box(0.24, 0.46, 0.035, 0.03), "#2b2725", 0, 0.28, 0, -0.28, -0.25, 0); at(box(0.2, 0.4, 0.012, 0.02), "#ff8a4c", 0.004, 0.282, 0.02, -0.28, -0.25, 0); at(box(0.12, 0.12, 0.012, 0.02), "#fffaf0", 0.006, 0.31, 0.032, -0.28, -0.25, 0); break;
    case "cups": for (const d of [-0.13, 0.13]) { at(cyl(0.085, 0.065, 0.16), d < 0 ? "#fffaf0" : "#ff6a2b", d, 0.09, 0); at(cyl(0.07, 0.07, 0.01), "#3a2116", d, 0.165, 0); } break;
  }
}
function hair(kind: Hair, hue: string, skin: string): { put: (p: Put) => void } {
  return { put: (p) => {
    p(ball(0.29, 22), skin); p(ball(0.03, 8), "#1b1412", -0.1, 0.01, 0.275); p(ball(0.03, 8), "#1b1412", 0.1, 0.01, 0.275); p(ball(0.045, 8), "#e98f72", -0.17, -0.07, 0.225); p(ball(0.045, 8), "#e98f72", 0.17, -0.07, 0.225);
    const cap = (r: number, len: number) => new THREE.SphereGeometry(r, 22, 12, 0, Math.PI * 2, 0, len);
    if (kind === "scarf") { const g = new THREE.SphereGeometry(0.335, 24, 18, Math.PI / 2 + 0.7, Math.PI * 2 - 1.4); p(g, hue, 0, 0, -0.012); p(new THREE.SphereGeometry(0.335, 22, 8, 0, Math.PI * 2, 0, 0.78), hue, 0, 0.005, -0.012); p(new THREE.TorusGeometry(0.2, 0.07, 10, 22), hue, 0, -0.24, 0.0, Math.PI / 2, 0, 0); p(cyl(0.19, 0.43, 0.4, 24), hue, 0, -0.43, 0.02); p(ball(0.045, 8), "#fff4e0", 0.14, -0.3, 0.27); return; }
    if (kind === "cap") { p(cap(0.315, 1.35), hue, 0, 0.03, 0); p(cyl(0.2, 0.2, 0.03), hue, 0, 0.1, 0.24); return; }
    p(cap(0.315, 1.32), hue, 0, 0.02, -0.025, -0.32, 0, 0);
    if (kind === "bun") p(ball(0.13), hue, 0, 0.36, -0.06); if (kind === "long") { p(pill(0.13, 0.3), hue, -0.23, -0.12, -0.08); p(pill(0.13, 0.3), hue, 0.23, -0.12, -0.08); p(pill(0.2, 0.28), hue, 0, -0.1, -0.16); }
    if (kind === "curls") for (let i = 0; i < 11; i++) { const a = (i / 11) * Math.PI * 2; p(ball(0.11, 10), hue, Math.cos(a) * 0.24, 0.17 + (i % 2) * 0.09, Math.sin(a) * 0.2 - 0.06); }
  } };
}
function drawBoard(c: HTMLCanvasElement, cells: Cell[]) {
  const g = c.getContext("2d")!, W = c.width, H = c.height; g.fillStyle = "#141110"; g.fillRect(0, 0, W, H);
  cells.slice(0, 3).forEach(({ n, label, bar = null, hot }, i) => { const x = 54 + i * 326; g.fillStyle = hot ? "#ff6a2b" : "#f6efe4"; g.font = "150px Anton, sans-serif"; g.textBaseline = "alphabetic"; g.fillText(n, x, 208, 280); g.fillStyle = "#b9aea0"; g.font = "600 36px Archivo, sans-serif"; g.fillText(label, x, 266, 300); if (bar !== null) { g.fillStyle = "#352d29"; g.fillRect(x, 294, 270, 12); g.fillStyle = "#6fcf8f"; g.fillRect(x, 294, 270 * Math.max(0, Math.min(1, bar)), 12); } });
}

interface Api { set(a: Person[], b: Cell[]): void; dispose(): void }
function build(host: HTMLDivElement, room: keyof typeof ROOMS, onPlace: (p: Record<string, { x: number; y: number }>) => void): Api {
  const R = ROOMS[room], { seats: SEATS, floor: FLOOR, wall: WALL, teams: TEAM, tones: C, lead } = R, stage = SEATS[lead];
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches, renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false; host.appendChild(renderer.domElement);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 2, 1, 80), solid = new THREE.MeshLambertMaterial({ vertexColors: true });
  scene.add(new THREE.HemisphereLight("#fff4e6", "#7a6150", 2.5)); const sun = new THREE.DirectionalLight("#ffe6c8", 2.4); sun.position.set(-6, 13, 9); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 5; Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 10, bottom: -9, near: 1, far: 34 }); scene.add(sun);
  const glow = new THREE.PointLight("#ff6a2b", 9, 7, 1.6); glow.position.set(stage.x, 1.5, stage.z + 1.25); scene.add(glow);
  // ---- the room
  const B = batch(), P = B.put; P(box(FLOOR.w, 0.4, FLOOR.d, 0.18), C.floor, 0, -0.2, 0); P(box(FLOOR.w - 0.3, 0.02, FLOOR.d - 0.3, 0.01), C.inlay, 0, 0.006, 0);
  const back = -FLOOR.d / 2 + 0.1; P(box(FLOOR.w - 0.2, WALL, 0.16, 0.03), C.wall, 0, WALL / 2, back); P(box(FLOOR.w - 0.1, 0.82, 0.24, 0.05), C.base, 0, 0.41, back + 0.05); P(box(FLOOR.w - 0.05, 0.08, 0.3, 0.03), C.rail, 0, 0.84, back + 0.06);
  for (const [team, x, z, w, d] of R.rugs) P(rug(w, d), TEAM[team].rug, x, 0.012, z, -Math.PI / 2);
  P(cyl(1.95, 2.1, 0.22, 56), "#8c3c1f", stage.x, 0.1, stage.z + 0.15); P(cyl(1.78, 1.78, 0.03, 56), "#4a3a32", stage.x, 0.225, stage.z + 0.15);
  for (const [x, z] of R.plants) { P(cyl(0.28, 0.2, 0.44), "#c9603a", x, 0.22, z); for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2; P(new THREE.ConeGeometry(0.15, 0.95, 6), i % 2 ? "#4f8f5f" : "#3d7650", x + Math.sin(a) * 0.2, 0.86, z + Math.cos(a) * 0.16, Math.cos(a) * 0.42, 0, -Math.sin(a) * 0.42); } }
  for (const x of R.lamps) { const z = back + 1.7; P(cyl(0.012, 0.012, 1.0, 6), "#1b1614", x, 4.1, z); P(new THREE.ConeGeometry(0.3, 0.26, 24, 1, true), "#ff8a4c", x, 3.55, z); P(ball(0.09, 10), "#fff0cf", x, 3.45, z); }
  // ---- the photo set: a curved backdrop, a table, a camera and two soft lights
  if (R.set) {
    const { x, z } = R.set; P(cyl(1.95, 2.0, 0.1, 48), "#2c3338", x, 0.05, z); for (let i = -4; i <= 4; i++) { const a = i * 0.21; P(box(0.32, 1.7, 0.05, 0.02), "#efe6d6", x + Math.sin(a) * 1.4, 0.98, z + 0.35 - Math.cos(a) * 1.4, 0, -a, 0); }
    P(cyl(0.6, 0.64, 0.07, 36), "#d8c9b2", x, 0.72, z); P(cyl(0.09, 0.14, 0.6), "#8b7d70", x, 0.4, z); prop(P, "camera", x, 0.1, z + 1.35);
    for (const s of [-1, 1]) { P(cyl(0.03, 0.03, 1.5, 8), "#1b1614", x + s * 1.62, 0.85, z - 0.2); P(box(0.6, 0.6, 0.14, 0.05), "#1b1614", x + s * 1.62, 1.72, z - 0.2, 0.2, -s * 0.75, 0); P(box(0.52, 0.52, 0.05, 0.03), "#fff4dc", x + s * 1.57, 1.71, z - 0.13, 0.2, -s * 0.75, 0); }
  }
  // ---- desks and people
  interface Who { head: THREE.Group; armL: THREE.Group; armR: THREE.Group; paper: THREE.Mesh; screen: THREE.MeshBasicMaterial; mood: Mood; phase: number }
  const who: Record<string, Who> = {}, armG = pill(0.075, 0.3), paperG = new THREE.PlaneGeometry(0.34, 0.42), paperM = new THREE.MeshBasicMaterial({ color: "#ff8a4c", side: THREE.DoubleSide }), screenG = new THREE.PlaneGeometry(0.62, 0.38);
  Object.entries(SEATS).forEach(([id, s], i) => {
    const t = TEAM[s.team], lift = id === lead ? 0.24 : 0, { x, z } = s, y = lift, top = y + 0.86;
    P(box(2.0, 0.09, 0.95, 0.04), WOOD, x, top, z + 0.55); P(box(1.86, 0.56, 0.06, 0.03), t.panel, x, y + 0.52, z + 0.95); for (const dx of [-0.9, 0.9]) P(box(0.09, 0.82, 0.8, 0.03), "#8f633b", x + dx, y + 0.42, z + 0.55);
    P(box(0.66, 0.72, 0.1, 0.05), "#3a302b", x, y + 0.95, z - 0.5); P(cyl(0.05, 0.05, 0.5), "#2a2320", x, y + 0.3, z - 0.3); P(cyl(0.32, 0.32, 0.08), "#3a302b", x, y + 0.52, z - 0.25);
    P(pill(0.28, 0.3), t.shirt, x, y + 0.98, z - 0.18); P(cyl(0.09, 0.1, 0.12), s.skin, x, y + 1.36, z - 0.18);
    P(box(0.68, 0.035, 0.42, 0.015), "#2a2523", x, top + 0.06, z + 0.5); P(box(0.68, 0.44, 0.03, 0.015), "#2a2523", x, top + 0.27, z + 0.76, 0.2);
    P(cyl(0.05, 0.045, 0.11), i % 2 ? "#f6efe4" : t.panel, x - 0.72, top + 0.1, z + 0.72);
    if (s.prop === "camera") prop(P, s.prop, x + 1.45, y, z + 0.4); else if (s.prop === "sack") prop(P, s.prop, x - 1.4, y, z + 0.75); else if (s.prop === "container") prop(P, s.prop, x + 1.45, y, z + 1.1); else if (s.prop !== "ember") prop(P, s.prop, x + 0.68, top + 0.045, z + 0.55);
    const H = batch(); hair(s.hair, s.hue, s.skin).put(H.put); const head = new THREE.Group(), hm = H.mesh(solid); head.add(hm); head.position.set(x, y + HEAD_Y, z - 0.16); scene.add(head);
    const arm = (side: number) => { const g = new THREE.Group(), m = new THREE.MeshLambertMaterial({ color: t.shirt }), a = new THREE.Mesh(armG, m), h = new THREE.Mesh(ball(0.075, 12), new THREE.MeshLambertMaterial({ color: s.skin })); a.position.y = -0.2; h.position.y = -0.42; a.castShadow = true; g.add(a, h); g.position.set(x + side * 0.29, y + 1.2, z - 0.12); g.rotation.set(-1.15, 0, side * -0.22); scene.add(g); return g; };
    const screen = new THREE.MeshBasicMaterial({ color: "#3a332f" }), sm = new THREE.Mesh(screenG, screen); sm.position.set(x, top + 0.275, z + 0.742); sm.rotation.set(0.2, Math.PI, 0); scene.add(sm);
    const armL = arm(-1), armR = arm(1), paper = new THREE.Mesh(paperG, paperM); paper.position.set(0, -0.62, 0.02); paper.visible = false; armR.add(paper);
    who[id] = { head, armL, armR, paper, screen, mood: "idle", phase: i * 1.7 };
  });
  // ---- embers on the desk in the middle, and glowing cubes on the photo set
  const eg = batch(); for (let i = 0; i < 6; i++) eg.put(box(0.13, 0.13, 0.13, 0.015), "#ffffff", (i % 3) * 0.15 - 0.15, i < 3 ? 0.06 : 0.19, i < 3 ? 0 : 0.02, 0, i * 0.7, 0); const emberM = new THREE.MeshBasicMaterial({ color: "#ff6a2b" }), ember = eg.mesh(emberM); ember.castShadow = false; ember.position.set(stage.x + 0.66, 1.17, stage.z + 0.58); scene.add(ember); P(cyl(0.3, 0.24, 0.06), "#2a2320", stage.x + 0.66, 1.165, stage.z + 0.58);
  if (R.set) { const hot = new THREE.Mesh(ember.geometry, emberM); hot.scale.setScalar(1.5); hot.position.set(R.set.x, 0.76, R.set.z); scene.add(hot); const warm = new THREE.PointLight("#ff6a2b", 3.5, 4, 1.8); warm.position.set(R.set.x, 1.3, R.set.z + 0.2); scene.add(warm); }
  scene.add(B.mesh(solid));
  // ---- the wall: numbers and mark
  const cv = document.createElement("canvas"); cv.width = 1024; cv.height = 360; const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const frame = new THREE.Mesh(box(7.0, 2.5, 0.1, 0.05), new THREE.MeshLambertMaterial({ color: "#8f633b" })), face = new THREE.Mesh(new THREE.PlaneGeometry(6.76, 2.377), new THREE.MeshBasicMaterial({ map: tex })); frame.position.set(0, 3.12, back + 0.16); face.position.set(0, 3.12, back + 0.22); scene.add(frame, face);
  new THREE.TextureLoader().load("/brand/logomark.png", (m) => { m.colorSpace = THREE.SRGBColorSpace; for (const x of R.marks) { const p = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.05), new THREE.MeshBasicMaterial({ map: m, transparent: true })); p.position.set(x, 3.2, back + 0.1); scene.add(p); } dirty = true; }, undefined, () => undefined);
  let board: Cell[] | null = null, dirty = true, raf = 0, seen = true, last = 0, gone = false; const paint = () => { if (board) { drawBoard(cv, board); tex.needsUpdate = true; dirty = true; } }; void Promise.all([document.fonts.load("150px Anton"), document.fonts.load("600 36px Archivo")]).then(paint).catch(() => undefined);
  // ---- camera: the whole floor always fits
  const v = new THREE.Vector3();
  const fit = () => {
    const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; renderer.setSize(w, h); cam.aspect = w / h; const look = new THREE.Vector3(0, 0.9, -0.1), dir = new THREE.Vector3(0, 0.8, 1).normalize(); let d = 24;
    for (let k = 0; k < 40; k++) { cam.position.copy(look).addScaledVector(dir, d); cam.lookAt(look); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); const ok = [[-FLOOR.w / 2, 0, FLOOR.d / 2], [FLOOR.w / 2, 0, FLOOR.d / 2], [-FLOOR.w / 2, WALL, back], [FLOOR.w / 2, WALL, back], [0, -0.3, FLOOR.d / 2]].every(([x, y, z]) => { v.set(x, y, z).project(cam); return Math.abs(v.x) < 0.985 && Math.abs(v.y) < 0.975; }); if (ok) break; d *= 1.04; }
    const out: Record<string, { x: number; y: number }> = {}; for (const [id, s] of Object.entries(SEATS)) { v.set(s.x, (id === lead ? 0.24 : 0) + HEAD_Y + 0.36, s.z - 0.16).project(cam); out[id] = { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h }; } onPlace(out); renderer.shadowMap.needsUpdate = true; dirty = true;
  };
  const pose = (t: number) => { for (const p of Object.values(who)) { const q = t + p.phase; p.paper.visible = p.mood === "waiting"; p.armR.rotation.z = -0.22;
    if (p.mood === "working") { p.armL.rotation.x = -1.15 + Math.sin(q * 11) * 0.1; p.armR.rotation.x = -1.15 + Math.sin(q * 11 + 1.8) * 0.1; p.head.rotation.set(0.16 + Math.sin(q * 1.6) * 0.04, Math.sin(q * 0.7) * 0.1, 0); p.screen.color.set("#bfe9ff").multiplyScalar(0.86 + 0.14 * Math.sin(q * 5)); }
    else if (p.mood === "waiting") { p.armL.rotation.x = -1.15; p.armR.rotation.set(-2.9 + Math.sin(q * 2.2) * 0.07, 0, 0.5); p.head.rotation.set(-0.04, Math.sin(q * 0.6) * 0.12, Math.sin(q * 1.1) * 0.03); p.screen.color.set("#7a6c62"); }
    else if (p.mood === "paused") { p.armL.rotation.x = p.armR.rotation.x = -0.8; p.head.rotation.set(0.38, 0, 0); p.screen.color.set("#211c1a"); }
    else { p.armL.rotation.x = p.armR.rotation.x = -1.0; p.head.rotation.set(0.05, Math.sin(q * 0.45) * 0.34 * Math.max(0, Math.sin(q * 0.17)), 0); p.screen.color.set("#4d443e"); } }
    const e = 0.82 + 0.18 * Math.sin(t * 2.1) + 0.06 * Math.sin(t * 7.3); emberM.color.setRGB(1, 0.36 * e + 0.06, 0.1 * e); glow.intensity = 7 + 4 * e; };
  const frameLoop = (ms: number) => { raf = 0; if (gone) return; const busy = Object.values(who).some((p) => p.mood === "working"), gap = busy ? 32 : 48; if (dirty || (!still && ms - last >= gap)) { last = ms; pose(still ? 0 : ms / 1000); renderer.render(scene, cam); dirty = false; } if (seen && !document.hidden) raf = requestAnimationFrame(frameLoop); };
  const wake = () => { if (!raf && !gone && seen && !document.hidden) raf = requestAnimationFrame(frameLoop); };
  const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; wake(); }, { rootMargin: "80px" }); io.observe(host); const ro = new ResizeObserver(() => { fit(); wake(); }); ro.observe(host); document.addEventListener("visibilitychange", wake); fit(); wake();
  return {
    set(a, b) { for (const x of a) if (who[x.id]) who[x.id].mood = x.mood; if (JSON.stringify(b) !== JSON.stringify(board)) { board = b; paint(); } dirty = true; wake(); },
    dispose() { gone = true; cancelAnimationFrame(raf); io.disconnect(); ro.disconnect(); document.removeEventListener("visibilitychange", wake); scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); for (const x of [m.material].flat()) (x as THREE.Material | undefined)?.dispose(); }); tex.dispose(); renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove(); },
  };
}

export default function Stage({ agents, board, room = "team" }: { agents: Person[]; board: Cell[]; room?: keyof typeof ROOMS }) {
  const host = useRef<HTMLDivElement>(null), api = useRef<Api | null>(null), [at, setAt] = useState<Record<string, { x: number; y: number }>>({}), [flat, setFlat] = useState(false), [open, setOpen] = useState<string | null>(null), latest = useRef({ agents, board }); latest.current = { agents, board };
  useEffect(() => { if (!host.current) return; try { api.current = build(host.current, room, setAt); api.current.set(latest.current.agents, latest.current.board); } catch { setFlat(true); } return () => { api.current?.dispose(); api.current = null; }; }, [room]);   // no 3D here: the names stay, as a plain list
  useEffect(() => { api.current?.set(agents, board); }, [agents, board]);
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(null); }; addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [open]);
  const a = agents.find((x) => x.id === open), p = a && at[a.id], wide = host.current?.clientWidth ?? 0;
  return (
    <div className={`stage ${room}${flat ? " flat" : ""}`}>
      <div ref={host} className="stage-canvas" aria-hidden />
      <div className="stage-names">{agents.map((x) => (flat || at[x.id]) && (
        <button key={x.id} type="button" className={`seat ${x.mood}`} style={flat ? undefined : { left: at[x.id].x, top: at[x.id].y }} aria-expanded={open === x.id} title={x.note} onClick={() => setOpen(open === x.id ? null : x.id)}><b>{x.name}</b><span><i aria-hidden />{WORD[x.mood]}</span></button>))}</div>
      {a && <div className="seat-card" role="dialog" aria-label={a.name} style={p ? { left: Math.max(150, Math.min(wide - 150, p.x)), top: Math.min(p.y + 14, (host.current?.clientHeight ?? 999) - 190) } : undefined}><b>{a.name}</b><p>{a.role}.</p>{a.more?.map((m) => <p key={m} className="fine">{m}</p>)}<p className={`now ${a.mood}`}><i aria-hidden />{a.note}</p><div className="row"><Link className="btn sm" href={a.href}>Open its page</Link><button type="button" className="btn sm alt" onClick={() => setOpen(null)}>Close</button></div></div>}
    </div>
  );
}
