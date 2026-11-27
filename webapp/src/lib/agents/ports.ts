/** Ports and sea routes for the vessel tracker and the B/L check. Plain data and geometry, no network.
 *  Coordinates are approximate (a point off the port or in the middle of a strait). The routes are a few waypoints joined by great-circle
 *  segments, so distances are rough (a few per cent). They are good enough for "about how many days", not for navigation.
 *  A destination that is not in the table gets no route: the tracker then shows position and speed only and says why. */

export interface Pt { lat: number; lon: number }
export interface Port extends Pt { name: string; country: string; aliases: string[]; load?: boolean }

export const PORTS: Port[] = [
  { name: "Tanjung Priok", country: "Indonesia", lat: -6.10, lon: 106.88, aliases: ["jakarta", "priok", "tanjung priok", "tg priok", "tj priok", "idtpp", "idjkt"], load: true },
  { name: "Tanjung Emas", country: "Indonesia", lat: -6.95, lon: 110.42, aliases: ["semarang", "tanjung emas", "tg emas", "tj emas", "idsrg"], load: true },
  { name: "Tanjung Perak", country: "Indonesia", lat: -7.20, lon: 112.73, aliases: ["surabaya", "tanjung perak", "tg perak", "tj perak", "idsub"], load: true },
  { name: "Mersin", country: "Turkey", lat: 36.78, lon: 34.64, aliases: ["mersin", "trmer"] },
  { name: "Latakia", country: "Syria", lat: 35.52, lon: 35.77, aliases: ["latakia", "lattakia", "syltk"] },
  { name: "Beirut", country: "Lebanon", lat: 33.90, lon: 35.52, aliases: ["beirut", "lbbey"] },
  { name: "Alexandria", country: "Egypt", lat: 31.19, lon: 29.87, aliases: ["alexandria", "egaly"] },
  { name: "Aqaba", country: "Jordan", lat: 29.52, lon: 35.00, aliases: ["aqaba", "joaqj"] },
  { name: "Jeddah", country: "Saudi Arabia", lat: 21.48, lon: 39.17, aliases: ["jeddah", "jiddah", "saJED", "sajed"] },
  { name: "Dammam", country: "Saudi Arabia", lat: 26.50, lon: 50.20, aliases: ["dammam", "sadmm"] },
  { name: "Jebel Ali", country: "United Arab Emirates", lat: 25.01, lon: 55.06, aliases: ["jebel ali", "dubai", "aejea"] },
  { name: "Hamburg", country: "Germany", lat: 53.54, lon: 9.97, aliases: ["hamburg", "deham"] },
  { name: "Rotterdam", country: "Netherlands", lat: 51.95, lon: 4.05, aliases: ["rotterdam", "nlrtm"] },
  { name: "Antwerp", country: "Belgium", lat: 51.27, lon: 4.33, aliases: ["antwerp", "antwerpen", "beanr"] },
  { name: "Busan", country: "South Korea", lat: 35.10, lon: 129.04, aliases: ["busan", "pusan", "krpus"] },
  { name: "Yokohama", country: "Japan", lat: 35.45, lon: 139.65, aliases: ["yokohama", "jpyok"] },
];

/** Named waypoints. Passing some of them is worth telling the buyer about (notify). */
export const WP: Record<string, Pt & { label: string; notify?: boolean }> = {
  karimata: { lat: -2.0, lon: 108.5, label: "the Karimata Strait" },
  scs_w: { lat: 5.0, lon: 109.0, label: "the South China Sea" },
  luzon: { lat: 21.0, lon: 120.5, label: "the Luzon Strait" },
  taiwan: { lat: 24.0, lon: 119.3, label: "the Taiwan Strait" },
  ecs: { lat: 30.5, lon: 124.5, label: "the East China Sea" },
  japan_s: { lat: 31.0, lon: 132.0, label: "south of Kyushu" },
  kii: { lat: 33.6, lon: 138.5, label: "off the Kii Peninsula" },
  bangka: { lat: -2.5, lon: 105.6, label: "the Bangka Strait" },
  singapore: { lat: 1.2, lon: 103.85, label: "the Singapore Strait", notify: true },
  klang: { lat: 2.9, lon: 100.9, label: "the Strait of Malacca" },
  malacca_n: { lat: 5.9, lon: 95.0, label: "the northern end of the Strait of Malacca" },
  dondra: { lat: 5.8, lon: 80.6, label: "Sri Lanka" },
  comorin: { lat: 7.0, lon: 76.0, label: "the southern tip of India" },
  ras_hadd: { lat: 22.6, lon: 60.0, label: "the coast of Oman" },
  hormuz: { lat: 26.55, lon: 56.45, label: "the Strait of Hormuz", notify: true },
  aden: { lat: 12.8, lon: 50.0, label: "the Gulf of Aden" },
  bab: { lat: 12.6, lon: 43.4, label: "Bab-el-Mandeb", notify: true },
  ras_muhammad: { lat: 27.7, lon: 34.1, label: "the northern Red Sea" },
  tiran: { lat: 27.95, lon: 34.45, label: "the Strait of Tiran" },
  suez: { lat: 29.93, lon: 32.56, label: "Suez" },
  port_said: { lat: 31.27, lon: 32.31, label: "the Suez Canal", notify: true },
  cyprus_e: { lat: 35.0, lon: 34.9, label: "east of Cyprus" },
  crete_s: { lat: 34.0, lon: 24.0, label: "south of Crete" },
  sicily: { lat: 37.3, lon: 11.3, label: "the Strait of Sicily" },
  alboran: { lat: 37.0, lon: 1.0, label: "the western Mediterranean" },
  gibraltar: { lat: 35.95, lon: -5.6, label: "the Strait of Gibraltar", notify: true },
  st_vincent: { lat: 37.0, lon: -9.3, label: "Cape St Vincent" },
  finisterre: { lat: 43.3, lon: -9.9, label: "Cape Finisterre" },
  ushant: { lat: 48.6, lon: -5.5, label: "Ushant" },
  dover: { lat: 51.0, lon: 1.45, label: "the Dover Strait" },
  elbe: { lat: 53.95, lon: 8.3, label: "the Elbe mouth" },
  agulhas: { lat: -35.2, lon: 20.0, label: "Cape Agulhas" },
  good_hope: { lat: -34.6, lon: 18.2, label: "the Cape of Good Hope", notify: true },
  dakar: { lat: 15.0, lon: -18.5, label: "off Dakar" },
  canaries: { lat: 28.5, lon: -16.0, label: "the Canary Islands" },
};

const ASIA_WEST = ["bangka", "singapore", "klang", "malacca_n"];
const TO_RED_SEA = [...ASIA_WEST, "dondra", "aden", "bab"];
const VIA_SUEZ = [...TO_RED_SEA, "ras_muhammad", "suez", "port_said"];
const VIA_CAPE = [...ASIA_WEST, "dondra", "agulhas", "good_hope", "dakar", "canaries", "st_vincent", "gibraltar"];
const MED_FROM_GIB = ["alboran", "sicily", "crete_s"];
const NORTH_EU = ["st_vincent", "finisterre", "ushant", "dover"];

/** Routes per destination, without the load port. "alt" is the long way round, used when the vessel is clearly on it. */
export const ROUTES: Record<string, { main: string[]; alt?: string[]; mainName: string; altName?: string }> = {
  Mersin: { main: [...VIA_SUEZ, "cyprus_e"], alt: [...VIA_CAPE, ...MED_FROM_GIB, "cyprus_e"], mainName: "via Suez", altName: "via the Cape of Good Hope" },
  Latakia: { main: VIA_SUEZ, alt: [...VIA_CAPE, ...MED_FROM_GIB], mainName: "via Suez", altName: "via the Cape of Good Hope" },
  Beirut: { main: VIA_SUEZ, alt: [...VIA_CAPE, ...MED_FROM_GIB], mainName: "via Suez", altName: "via the Cape of Good Hope" },
  Alexandria: { main: VIA_SUEZ, alt: [...VIA_CAPE, ...MED_FROM_GIB], mainName: "via Suez", altName: "via the Cape of Good Hope" },
  Aqaba: { main: [...TO_RED_SEA, "tiran"], mainName: "via Bab-el-Mandeb" },
  Jeddah: { main: TO_RED_SEA, mainName: "via Bab-el-Mandeb" },
  Dammam: { main: [...ASIA_WEST, "dondra", "comorin", "ras_hadd", "hormuz"], mainName: "via Hormuz" },
  "Jebel Ali": { main: [...ASIA_WEST, "dondra", "comorin", "ras_hadd", "hormuz"], mainName: "via Hormuz" },
  Hamburg: { main: [...VIA_SUEZ, "crete_s", "sicily", "alboran", "gibraltar", ...NORTH_EU, "elbe"], alt: [...VIA_CAPE.slice(0, -2), ...NORTH_EU, "elbe"], mainName: "via Suez", altName: "via the Cape of Good Hope" },
  Rotterdam: { main: [...VIA_SUEZ, "crete_s", "sicily", "alboran", "gibraltar", ...NORTH_EU], alt: [...VIA_CAPE.slice(0, -2), ...NORTH_EU], mainName: "via Suez", altName: "via the Cape of Good Hope" },
  Antwerp: { main: [...VIA_SUEZ, "crete_s", "sicily", "alboran", "gibraltar", ...NORTH_EU], alt: [...VIA_CAPE.slice(0, -2), ...NORTH_EU], mainName: "via Suez", altName: "via the Cape of Good Hope" },
  Busan: { main: ["karimata", "scs_w", "taiwan", "ecs"], mainName: "via the Taiwan Strait" },
  Yokohama: { main: ["karimata", "scs_w", "luzon", "japan_s", "kii"], mainName: "via the Luzon Strait" },
};

export const norm = (x: string) => x.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

/** Finds a port by name, alias or UN/LOCODE inside free text ("MERSIN, TURKEY", "Jakarta, Indonesia"). */
export function findPort(text?: string): Port | undefined {
  if (!text) return undefined;
  const t = ` ${norm(text)} `;
  let best: { p: Port; len: number } | undefined;
  for (const p of PORTS) for (const a of [p.name, ...p.aliases]) { const k = norm(a); if (k && t.includes(` ${k} `) && (!best || k.length > best.len)) best = { p, len: k.length }; }
  return best?.p;
}

const R = 3440.065;                                   // earth radius in nautical miles
const rad = (d: number) => (d * Math.PI) / 180;
/** Great-circle distance in nautical miles. */
export function nm(a: Pt, b: Pt): number {
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface RoutePlan { name: string; points: (Pt & { key: string; label: string; notify?: boolean })[] }
/** The route from the load port to the destination, main and (if any) alternative. */
export function routesFor(from: Port, to: Port): RoutePlan[] {
  const r = ROUTES[to.name]; if (!r) return [];
  const mk = (keys: string[], name: string): RoutePlan => ({ name, points: [{ ...from, key: "origin", label: from.name }, ...keys.map((k) => ({ ...WP[k], key: k })), { ...to, key: "destination", label: to.name }] });
  return [mk(r.main, r.mainName), ...(r.alt ? [mk(r.alt, r.altName!)] : [])];
}

/** Where a position sits on a route: distance off the route, distance still to go, and the waypoints already behind it. */
export function onRoute(p: Pt, route: RoutePlan): { offNm: number; toGoNm: number; passed: string[] } {
  const pts = route.points; let best = { off: Infinity, toGo: 0, seg: 0 };
  const after = (i: number) => { let d = 0; for (let k = i + 1; k < pts.length - 1; k++) d += nm(pts[k], pts[k + 1]); return d; };
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], c = Math.cos(rad((a.lat + b.lat) / 2));
    const bx = (b.lon - a.lon) * c, by = b.lat - a.lat, px = (p.lon - a.lon) * c, py = p.lat - a.lat;
    const t = Math.max(0, Math.min(1, (px * bx + py * by) / (bx * bx + by * by || 1)));
    const proj = { lat: a.lat + t * (b.lat - a.lat), lon: a.lon + t * (b.lon - a.lon) };
    const off = nm(p, proj);
    if (off < best.off) best = { off, toGo: nm(proj, b) + after(i), seg: i };
  }
  return { offNm: Math.round(best.off), toGoNm: Math.round(best.toGo), passed: pts.slice(1, best.seg + 1).map((x) => x.key) };
}

const AREAS: { name: string; lat: [number, number]; lon: [number, number] }[] = [
  { name: "the Java Sea", lat: [-8, -3], lon: [105, 117] },
  { name: "the Strait of Malacca", lat: [0.5, 6.5], lon: [95, 104] },
  { name: "the South China Sea", lat: [-3, 22], lon: [104, 121] },
  { name: "the Red Sea", lat: [12.5, 30], lon: [32, 44] },
  { name: "the Gulf of Aden", lat: [10, 15], lon: [43, 52] },
  { name: "the Persian Gulf", lat: [24, 30.5], lon: [47.5, 56.5] },
  { name: "the Arabian Sea", lat: [5, 25], lon: [52, 75] },
  { name: "the Bay of Bengal", lat: [5, 22], lon: [80, 95] },
  { name: "the Mediterranean", lat: [30, 46], lon: [-5.5, 36.5] },
  { name: "the North Sea", lat: [51, 60], lon: [-4, 10] },
  { name: "the Indian Ocean", lat: [-40, 5], lon: [20, 110] },
  { name: "the Atlantic", lat: [-40, 60], lon: [-60, -5] },
  { name: "the Pacific", lat: [-40, 60], lon: [121, 180] },
];
/** A plain description of where a position is: near a port or waypoint, else the sea area, else the coordinates. */
export function placeOf(p: Pt): string {
  for (const port of PORTS) if (nm(p, port) <= 25) return `at or near ${port.name}`;
  let near: { label: string; d: number } | undefined;
  for (const w of Object.values(WP)) { const d = nm(p, w); if (d <= 120 && (!near || d < near.d)) near = { label: w.label, d }; }
  if (near) return `near ${near.label}`;
  const a = AREAS.find((x) => p.lat >= x.lat[0] && p.lat <= x.lat[1] && p.lon >= x.lon[0] && p.lon <= x.lon[1]);
  return a ? `in ${a.name}` : `at sea (${p.lat.toFixed(1)}, ${p.lon.toFixed(1)})`;
}
