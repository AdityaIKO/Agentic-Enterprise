/** The two offices drawn by Stage.tsx: the whole team on the first page, and the content team in the studio. Only places, colours and things on the desks. */
export type Hair = "short" | "bun" | "scarf" | "cap" | "curls" | "long";
export interface Palette { rug: string; panel: string; shirt: string }
export interface Seat { x: number; z: number; team: string; skin: string; hair: Hair; hue: string; prop: string }
export interface Room {
  floor: { w: number; d: number }; wall: number; tones: { floor: string; inlay: string; wall: string; base: string; rail: string }; teams: Record<string, Palette>; seats: Record<string, Seat>; lead: string /* sits on the round stage in the middle, with the embers */;
  rugs: [team: string, x: number, z: number, w: number, d: number][]; plants: [number, number][]; lamps: number[]; marks: number[] /* the logo on the wall */; set?: { x: number; z: number } /* a small photo set with glowing charcoal */;
}
const TEAMS: Record<string, Palette> = {
  promote: { rug: "#33513f", panel: "#8fc7a2", shirt: "#a9dbb9" }, supply: { rug: "#2f4a5b", panel: "#8dbbd8", shirt: "#a8cfe8" }, money: { rug: "#5d4c20", panel: "#e8c25c", shirt: "#f4d684" },
  sell: { rug: "#63301f", panel: "#f09468", shirt: "#ffb591" }, lead: { rug: "#3b322e", panel: "#ff6a2b", shirt: "#f6efe4" },
};
export const ROOMS: Record<"team" | "studio", Room> = {
  team: {
    floor: { w: 20.4, d: 13.4 }, wall: 4.5, tones: { floor: "#7a6454", inlay: "#6a5546", wall: "#4a3c34", base: "#a54a26", rail: "#d98a57" }, teams: TEAMS, lead: "orchestrator",
    seats: {
      marketing: { x: -7.6, z: -3.9, team: "promote", skin: "#c98f63", hair: "curls", hue: "#2a1a14", prop: "horn" }, content: { x: -4.2, z: -3.9, team: "promote", skin: "#8f5a38", hair: "bun", hue: "#17100d", prop: "camera" },
      orchestrator: { x: 0, z: -3.75, team: "lead", skin: "#b87d52", hair: "short", hue: "#15100e", prop: "ember" },
      procurement: { x: 4.2, z: -3.9, team: "supply", skin: "#d8a67c", hair: "cap", hue: "#3b4a55", prop: "sack" }, logistics: { x: 7.6, z: -3.9, team: "supply", skin: "#7c4c2f", hair: "short", hue: "#120d0b", prop: "container" },
      leads: { x: -5.9, z: 0.35, team: "promote", skin: "#d8a67c", hair: "scarf", hue: "#e9e2d4", prop: "globe" }, finance: { x: 0, z: 0.65, team: "money", skin: "#c98f63", hair: "long", hue: "#241611", prop: "coins" }, docs: { x: 5.9, z: 0.35, team: "supply", skin: "#b87d52", hair: "scarf", hue: "#4d6f86", prop: "papers" },
      registry: { x: -8.25, z: 4.65, team: "sell", skin: "#8f5a38", hair: "short", hue: "#17100d", prop: "clipboard" }, rfq: { x: -4.95, z: 4.65, team: "sell", skin: "#d8a67c", hair: "bun", hue: "#5a2d18", prop: "letters" }, memory: { x: -1.65, z: 4.65, team: "sell", skin: "#c98f63", hair: "scarf", hue: "#c65f39", prop: "drawer" },
      followup: { x: 1.65, z: 4.65, team: "sell", skin: "#7c4c2f", hair: "curls", hue: "#1a110d", prop: "clock" }, quote: { x: 4.95, z: 4.65, team: "sell", skin: "#e0b48c", hair: "short", hue: "#70401f", prop: "tag" }, negotiation: { x: 8.25, z: 4.65, team: "sell", skin: "#b87d52", hair: "cap", hue: "#7a2f18", prop: "cups" },
    },
    rugs: [["promote", -5.95, -1.6, 7.3, 6.9], ["supply", 5.95, -1.6, 7.3, 6.9], ["money", 0, 0.98, 3.9, 2.8], ["sell", 0, 4.75, 19.4, 3.1]], plants: [[-9.55, -5.7], [-2.35, -5.8], [2.35, -5.8], [9.55, -5.7]], lamps: [-7.6, -4.2, 4.2, 7.6], marks: [-5.9, 5.9],
  },
  studio: {
    floor: { w: 20.4, d: 11.6 }, wall: 4.5, tones: { floor: "#5f6a70", inlay: "#4c565c", wall: "#333c43", base: "#a54a26", rail: "#d98a57" }, lead: "director",
    teams: { think: { rug: "#3c4a2c", panel: "#c3d37e", shirt: "#d8e6a0" }, words: { rug: "#2f4a5b", panel: "#8dbbd8", shirt: "#a8cfe8" }, make: { rug: "#63301f", panel: "#f09468", shirt: "#ffb591" }, lead: TEAMS.lead },
    seats: {
      idea: { x: -7.7, z: -3.0, team: "think", skin: "#d8a67c", hair: "curls", hue: "#2a1a14", prop: "bulb" }, eye: { x: -4.2, z: -3.0, team: "think", skin: "#8f5a38", hair: "scarf", hue: "#8a9a4b", prop: "lens" },
      director: { x: 0, z: -2.85, team: "lead", skin: "#b87d52", hair: "cap", hue: "#2b2320", prop: "ember" },
      writer: { x: 4.2, z: -3.0, team: "words", skin: "#c98f63", hair: "long", hue: "#241611", prop: "letters" }, linguist: { x: 7.7, z: -3.0, team: "words", skin: "#e0b48c", hair: "bun", hue: "#70401f", prop: "globe" },
      memory: { x: -7.7, z: 2.2, team: "make", skin: "#c98f63", hair: "scarf", hue: "#c65f39", prop: "drawer" }, editor: { x: -4.0, z: 2.2, team: "make", skin: "#7c4c2f", hair: "short", hue: "#120d0b", prop: "clapper" },
      guard: { x: 4.0, z: 2.2, team: "make", skin: "#d8a67c", hair: "short", hue: "#17100d", prop: "clipboard" }, publisher: { x: 7.7, z: 2.2, team: "make", skin: "#b87d52", hair: "bun", hue: "#5a2d18", prop: "phone" },
    },
    rugs: [["think", -5.95, -2.7, 7.4, 3.3], ["words", 5.95, -2.7, 7.4, 3.3], ["make", -5.85, 2.5, 7.4, 3.3], ["make", 5.85, 2.5, 7.4, 3.3]], plants: [[-9.55, -4.85], [-2.35, -4.95], [2.35, -4.95], [9.55, -4.85]], lamps: [-7.7, -4.2, 4.2, 7.7], marks: [-5.9, 5.9], set: { x: 0, z: 2.4 },
  },
};
