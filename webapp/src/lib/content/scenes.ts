/** What a photo or a moment of a clip shows, and which words it may stand under. Pure, safe for the browser.
 *  The picture expert (sight.ts) looks at every file once and notes the scenes; until then the owner's label is all there is. The words of a post are matched
 *  against the scenes, so a line about burning stands on glowing charcoal and a line about the lab never on a container. */
import type { ContentAsset, ShotType } from "./types";

export type Scene = "glow" | "grill" | "hookah" | "ash" | "charcoal" | "packs" | "boxes" | "container" | "making" | "raw" | "lab" | "people" | "place" | "other";
/** For the picture expert's question, and for the owner in the library. */
export const SCENES: Record<Scene, { name: string; ask: string }> = {
  glow: { name: "glowing charcoal", ask: "charcoal that glows, burns or is being lit" }, grill: { name: "charcoal in a grill", ask: "charcoal or food on a grill or barbecue" }, hookah: { name: "charcoal on a hookah", ask: "charcoal on or next to a hookah" },
  ash: { name: "ash", ask: "ash, or charcoal burnt down to ash" }, charcoal: { name: "the charcoal itself", ask: "unburnt charcoal pieces seen clearly: cubes, sticks, briquettes, lumps, in the hand, on a tray or in an open box" },
  packs: { name: "packed charcoal", ask: "charcoal in its inner packing: plastic wrap, inner boxes, small bags" }, boxes: { name: "boxes or sacks", ask: "closed cartons, sacks or pallets, no charcoal to be seen" }, container: { name: "container or truck", ask: "a shipping container or truck, or goods being loaded into one" },
  making: { name: "production", ask: "machines, moulds, drying racks or trays, ovens, workers making charcoal" }, raw: { name: "raw material", ask: "coconut shells, coconuts, palm trees, wood, sawdust or charcoal powder before pressing" },
  lab: { name: "quality test", ask: "something being tested or measured: a scale, a moisture or temperature meter, a laboratory, a lab report, a certificate" }, people: { name: "people", ask: "people are the main thing" }, place: { name: "an empty place", ask: "a room, wall, floor, yard or building where no product is the main thing" }, other: { name: "something else", ask: "none of these" },
};
export const isScene = (x: unknown): x is Scene => typeof x === "string" && x in SCENES;

/** One moment of a clip. clear: sharp enough to be used. */
export interface Moment { t: number; scenes: Scene[]; clear: boolean; open: number }
export interface Sight { at: string; model: string; rule: number; shows: string; scenes: Scene[]; open: number /* 0..3: how good it is as the first picture of a post */; moments?: Moment[] }

const LABEL: Record<ShotType, Scene[]> = { product: ["charcoal"], ember: ["glow"], "burn-test": ["glow", "ash"], process: ["making"], packing: ["boxes", "packs"], loading: ["container", "boxes"], lab: ["lab"], team: ["people"], other: ["other"] };
type Seen = Pick<ContentAsset, "shot"> & { sight?: Sight; shotFixed?: string };
/** What a file shows: what the picture expert saw; the owner's label when nobody has looked yet, or on top when the owner corrected it afterwards. */
export function scenesOf(a: Seen): Scene[] { const l = LABEL[a.shot] ?? ["other"]; return !a.sight ? l : a.shotFixed && a.shotFixed > a.sight.at ? [...new Set([...l, ...a.sight.scenes])] : a.sight.scenes.length ? a.sight.scenes : ["other"]; }

/** How well a scene goes with a word: 3 shows it, 2 goes with it, 1 shows the product but not this, nothing = does not belong there. */
type Fit = Partial<Record<Scene, 1 | 2 | 3>>;
const BURN: Fit = { glow: 3, grill: 3, hookah: 3, ash: 2, charcoal: 1 }, LOAD: Fit = { container: 3, boxes: 2, packs: 1 }, TEST: Fit = { lab: 3, ash: 2, glow: 2, charcoal: 2, packs: 1 };
const WORDS: Record<string, Fit> = {
  burn: BURN, energy: { ...BURN, hookah: 2 }, ash: { ash: 3, glow: 3, hookah: 2, grill: 2, lab: 2, charcoal: 1 }, size: { charcoal: 3, packs: 2, lab: 2, making: 1, glow: 1 }, long: { charcoal: 3, packs: 2, making: 2, glow: 1 },
  moq: LOAD, one: LOAD, inside: { container: 3, boxes: 3, packs: 2 }, port: LOAD, lab: TEST, tested: TEST, report: TEST, from: { making: 3, raw: 3, charcoal: 1 },
};
const word = (id: string) => id.replace("Max", "");
export const fitScenes = (id: string, scenes: Scene[]): number => { const f = WORDS[word(id)] ?? { charcoal: 2 }; return scenes.reduce((m, s) => Math.max(m, f[s] ?? 0), 0); };
/** How well a file goes with a word, 0 to 3. */
export const fit = (id: string, a: Seen) => fitScenes(id, scenesOf(a));
/** Enough to stand under the word. */
export const GOES = 2;
/** Shows anything worth looking at: not an empty room, not something unknown. */
export const worth = (scenes: Scene[]) => scenes.some((s) => !["place", "other", "people"].includes(s));
/** The scenes a kind of shot stands for, for the shots between the words. */
export const scenesFor = (shots: ShotType[]): Set<Scene> => new Set(shots.flatMap((s) => LABEL[s] ?? []));

/** What the owner is asked to film when nothing goes with a word. */
export const WANTED: Record<string, string> = { burn: "glowing or burning charcoal", ash: "glowing charcoal or its ash", energy: "burning charcoal", size: "the charcoal close up", long: "the charcoal close up", moq: "a container being loaded", one: "a container being loaded", inside: "a loaded container", port: "a container being loaded", lab: "a test: scale, moisture meter or lab report", tested: "a test: scale, moisture meter or lab report", report: "a test: scale, moisture meter or lab report", from: "production or the raw material" };

/** The parts of a clip that may be used, best first for the asked scenes. Without a look the whole clip counts (from skip on). */
export interface Part { from: number; to: number; scenes: Scene[]; open: number }
export function partsOf(a: Pick<ContentAsset, "duration"> & Seen, skip = 0.4): Part[] {
  const end = Math.max(0, (a.duration ?? 0) - 0.1), m = a.sight?.moments; if (!m?.length) return [{ from: Math.min(skip, end), to: end, scenes: scenesOf(a), open: a.sight?.open ?? 2 }];
  const own = a.shotFixed && a.shotFixed > a.sight!.at ? LABEL[a.shot] : [], out: Part[] = [];
  m.forEach((x, i) => {
    if (!x.clear) return; const from = i ? (m[i - 1].t + x.t) / 2 : Math.min(skip, x.t), to = i < m.length - 1 ? (x.t + m[i + 1].t) / 2 : end, last = out[out.length - 1], scenes = [...new Set([...own, ...x.scenes])];
    if (last && Math.abs(last.to - from) < 0.02 && last.scenes.join() === scenes.join()) { last.to = to; last.open = Math.max(last.open, x.open); } else out.push({ from, to, scenes, open: x.open });      // the same thing goes on: one longer part
  });
  return out.map((p) => ({ ...p, from: +p.from.toFixed(2), to: +Math.min(p.to, end).toFixed(2) })).filter((p) => p.to > p.from);
}
/** One sentence for the owner. */
export const saysOf = (a: Seen) => (a.sight ? `${a.sight.shows.replace(/\.$/, "")}. Good for words about: ${topics(a).join(", ") || "nothing yet"}.` : "Not looked at yet: the label counts.");
const TOPIC: [string, string][] = [["burn", "burning and heat"], ["ash", "ash"], ["size", "size and shape"], ["lab", "testing"], ["moq", "containers and ordering"], ["from", "how it is made"]];
export const topics = (a: Seen) => TOPIC.filter(([id]) => fit(id, a) >= GOES).map(([, n]) => n);
/** The label and the picture say different things: worth telling the owner. */
export const mislabelled = (a: Seen) => !!a.sight && !(a.shotFixed && a.shotFixed > a.sight.at) && a.shot !== "other" && a.shot !== "team" && !a.sight.scenes.some((s) => LABEL[a.shot].includes(s));
