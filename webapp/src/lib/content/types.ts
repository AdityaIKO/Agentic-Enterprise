/** Data kept for the content studio. Media files live next to the data file (see media.ts); the store keeps only their names and facts. */
import type { LangId, PlatformId } from "../agents/content";
import type { LineId } from "./lines";
import type { Sight } from "./scenes";

export type ShotType = "product" | "ember" | "burn-test" | "process" | "packing" | "loading" | "lab" | "team" | "other";
export const SHOT_TYPES: { id: ShotType; name: string; hint: string }[] = [
  { id: "product", name: "Product close-up", hint: "The charcoal itself: cubes, fingers, lumps, in hand or on a surface" },
  { id: "ember", name: "Ember / glow", hint: "Charcoal burning, ember glow, smoke-free heat" },
  { id: "burn-test", name: "Burn or ash test", hint: "In a hookah bowl or grill, ash colour, timer" },
  { id: "process", name: "Production", hint: "Pressing, drying, sorting, the factory floor" },
  { id: "packing", name: "Packing", hint: "Inner boxes, master boxes, bags, labels" },
  { id: "loading", name: "Container loading", hint: "Pallets or cartons going into the container, sealed container" },
  { id: "lab", name: "Quality check", hint: "Weighing, moisture or ash test, lab report on the table" },
  { id: "team", name: "People at work", hint: "Your team; only people who agreed to be filmed" },
  { id: "other", name: "Other", hint: "Anything else" },
];
export const isShot = (x: unknown): x is ShotType => SHOT_TYPES.some((s) => s.id === x);

export interface ContentAsset {
  id: string; kind: "image" | "video" | "music"; file: string; thumb?: string; original: string; bytes: number; sha256: string;
  dhash?: string;                                   // 64-bit difference hash (hex) of the picture or the middle frame, for "looks like" duplicates
  w?: number; h?: number; duration?: number; hasAudio?: boolean;
  line: LineId | "all"; shot: ShotType; note: string; rights: boolean;
  uploadedAt: string; source: "upload" | "telegram" | "test";
  quality: { sharpness?: number; brightness?: number; flags: string[]; level: "good" | "warn" | "bad" };
  archived?: boolean;                               // not offered to the editor any more: in the bin (deletedAt), or hidden before there was a bin
  deletedAt?: string; gone?: boolean;               // when the owner deleted it; gone = the file itself is erased, only this record stays, so numbers and old posts keep their meaning
  vision?: { at: string; model: string; watermark: boolean; foreignLogo: boolean; blurry: boolean; notes: string; rule?: number };   // the visual check's look at this file, done once
  sight?: Sight; shotFixed?: string;                // what the picture expert saw in it (sight.ts), and when the owner last corrected the label
  used: { date: string; platform: PlatformId }[];
}

export type AngleId = "close-up" | "burn" | "process" | "packing" | "quality" | "question";
export type DayStatus = "brief" | "editing" | "in-review" | "awaiting-owner" | "approved" | "changes" | "skipped" | "done" | "failed";

/** One shot. text: a big line and a small one. "card" exists only in days made before the panel layout (a text scene without footage). */
export interface EditSlot {
  role: "hook" | "body" | "proof" | "card" | "end"; assetId?: string; start: number; dur: number; text: string[]; still?: boolean;
  about?: string;                                                                       // which word it stands for (burn, ash, lab ...): the picture has to show that
  panel?: boolean;                                                                      // video: a shot that says something (box look: on a panel below the footage, instead of on it)
  melt?: boolean;                                                                       // video, soft look: footage of another shape than the platform; it covers a part of the frame and melts into the ground
  layout?: "panel" | "paper" | "photo"; kicker?: string; facts?: [string, string][]; cta?: string;   // pictures: which layout, product name, numbers from the spec, reply line
}
export interface EditPlan { platform: PlatformId; variant: "A" | "B"; w: number; h: number; kind: "video" | "image"; slots: EditSlot[]; musicId?: string; lang: LangId; seconds: number; params: EditParams; look?: "soft"; repeat?: string /* why it must not go out: its opening picture was on this social media already */ }   // look: without it, the plan was made in the box look
export interface EditParams {
  look?: "soft" | "box";                // soft (the standard): full pictures, words on a soft shade, pictures melt into each other. box: words on a plain panel beside the picture
  pace: number; brightness: number; textScale: number; music: boolean; maxSlots?: number; hookSkip?: number; avoid?: string[];
  frame?: "auto" | "fill" | "framed";   // auto: footage of another shape (landscape in a vertical video) is shown whole on a blurred copy, not cropped thin
  cards?: boolean;                      // the words of the middle shots stand on a panel below the footage (default), instead of on the footage
  cardSec?: number;                     // how long a shot with words stays on screen
  words?: number;                       // the owner asked for other words: the next opening line for this idea
  glow?: boolean;                       // false: leave pink embers as the camera saw them
  say?: string[];                       // the order of the answers after the opening line, chosen by the idea maker
}
export interface Measured { duration?: number; loudness?: number; blackSec?: number; bytes: number; w: number; h: number; hasAudio?: boolean; contrast?: number; enlarged?: number }
export interface Render {
  platform: PlatformId; file: string; thumb?: string; kind: "video" | "image"; plan: EditPlan; measured?: Measured; error?: string;
  sound?: "none" | "kept" | "ok";   // video: none = silent; kept = the sound could not be taken out, so it is held back; ok = the owner's choice, a track he ticked or a file he let go. Missing = made before this was looked after
  polished?: { at: string; by: string; original: string; notes: string[] };   // the owner replaced the agents' cut with a file polished in CapCut; original = the agents' file
}

export type Role = "Editor" | "Asset manager" | "Marketing" | "Compliance" | "Linguist" | "Brand" | "Visual check" | "Picture expert" | "Supervisor";
export interface Check { id: string; ok: boolean; level: "fail" | "warn"; note: string; platforms?: PlatformId[] }      // platforms: only these must not go out unseen because of it
export interface Review { role: Role; variant: "A" | "B"; score: number; pass: boolean; checks: Check[]; notes: string[] }
export interface Version { id: string; variant: "A" | "B"; round: number; renders: Render[]; reviews: Review[]; score: number; createdAt: string }

/** One upload. sending: on its way now. tries and retry: it failed before anything was published, so KCMAS tries again by itself. */
export interface Outcome { t: string; id?: string; url?: string; error?: string; sending?: boolean; tries?: number; retry?: boolean; wait?: number; look?: string /* an error came back while publishing: KCMAS looks whether it is there before anything is sent again */; looks?: number;
  offline?: boolean /* this computer could not reach the network: tried again today and the day after, it does not count as a try */; queued?: boolean /* the owner let it be sent again and it waits for its turn */; seen?: "yes" | "no" /* looked for on the account afterwards */; seenAt?: string; checks?: number }
export interface ContentDay {
  id: string; date: string; slot?: number;             // slot: 2 for the second post of a day; the first has none
  extra?: boolean;                                     // asked for by the owner on top of the plan
  line: LineId; angle: AngleId; title: string; why: string[];
  platforms: { platform: PlatformId; time: string }[]; langs: LangId[]; screenLang: LangId; seconds: number;
  needs: { shot: ShotType; min: number; have: number }[];
  status: DayStatus; createdAt: string; log: { t: string; who: string; text: string }[];
  versions: Version[]; chosen?: string; proposalId?: string; feedback: string[]; params: EditParams;
  packaged: Partial<Record<PlatformId, string>>;      // platform -> time the ready-to-post package went out
  recuts?: number;                                     // made again because its opening picture was used before
  test?: boolean;                                      // made from test footage, not real assets
  auto?: boolean;                                      // approved by the owner's standing OK (autopilot), not looked at one by one
  yes?: boolean;                                       // the owner had said OK before it was made again with another opening picture: no second OK is needed
  rush?: boolean;                                      // the owner wants it out now, not at the planned times
  held?: Partial<Record<PlatformId, string>>;          // autopilot: not posted there, and why; the owner can still let it go
  handed?: Partial<Record<PlatformId, string>>;        // when the owner ticked "I posted it"
  published?: Partial<Record<PlatformId, Outcome>>;    // what KCMAS posted itself, or why it could not
  insights?: Partial<Record<PlatformId, { at: string; reach?: number; interactions?: number; error?: string }>>;   // how a post did, read back from Meta
  footage?: FootagePick;                               // footage the owner chose for this day; without it the editor chooses from the library
  recheck?: boolean;                                   // look again whether a free picture stands behind the headline before the next cut
  turned?: string[];                                   // opening lines the owner has turned down for this post
  asked?: boolean;                                     // the owner chose the product or the topic: the idea maker keeps to it
  idea?: { at: string; by: "model" | "rules"; why: string; note: string };                            // the idea maker's thoughts: why this one now, and what the post should tell
  copy?: { at: string; by: "model" | "rules"; hook: string; lines: Partial<Record<LangId, string>>; notes: string[] };   // the copywriter's own sentences for this post, per language; they count only while the opening line is the same
  post?: LangId[];                                     // the languages of its captions, as they were set when the idea was made
  own?: Partial<Record<PlatformId, string>>;           // the owner's own caption for one place, used instead of the team's
}

/** Footage the owner chose. "only": the edit uses these files and nothing else; "plus": these first, gaps filled from the library.
 *  ids keep the owner's order (the order of the shots); first is the opening shot. Music among the ids is the track to use. */
export interface FootagePick { ids: string[]; first?: string; mode: "only" | "plus"; by: string; at: string }

/** The owner's taste, learned from change requests: edit settings that stay for every new day until changed again. */
export interface StyleMemory { params: Partial<EditParams>; notes: { t: string; text: string; understood: string[] }[] }

export interface ContentSettings {
  on: boolean; briefTime: string; editTime: string; seconds: number; screenLang: LangId;
  platforms: PlatformId[]; postTimes: Partial<Record<PlatformId, string>>; secondTimes: Partial<Record<PlatformId, string>>;   // secondTimes: when the second post of the day goes out
  perDay: number;                                      // how many different posts a day, 1 or 2; each goes to every platform
  autopilot?: { at: string; by: string };              // the owner's standing OK: what passes every required check is posted without asking
  lineLangs: Record<LineId, LangId[]>;
  coverDays?: number;                                  // how many days a picture rests before it opens a post on the same social media again; 0 = never again (covers.ts)
  postLangs?: LangId[];                                // the languages of every caption, one under the other, English first
  seasons: { name: string; lines: LineId[]; from: string; to: string }[];
  telegram?: { chatId?: number; pairCode?: string; pairedAt?: string; offset?: number };
  logo?: string;
  style?: StyleMemory;                                 // standing edit preferences learned from the owner's change requests
  autoPost?: PlatformId[];                           // platforms KCMAS posts to by itself (Facebook, Instagram) after the owner approved the day's final edit                                     // the brand mark put in the corner of every picture and clip (media path); default: public/brand/logomark.png
}
