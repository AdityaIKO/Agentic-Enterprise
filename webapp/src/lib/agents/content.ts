import type { Category, Settings } from "../types";
import { claimsCheck } from "./marketing";

/** Content studio agent: the platforms and their sizes and safe zones, the languages, and the approved product names. Pure.
 *  The words are in content/copy.ts, the layouts in content/overlay.ts. Nothing here draws a product: pictures are always the owner's own photos. */

export type PlatformId = "ig-feed" | "ig-story" | "ig-reel" | "fb-feed" | "fb-reel" | "fb-story" | "yt-thumb" | "yt-short" | "yt-video" | "linkedin" | "tiktok" | "x-post" | "wa-status" | "ig-story-video" | "fb-story-video";
export interface Platform {
  id: PlatformId; name: string; kind: "image" | "video"; w: number; h: number; ratio: string;
  safeTop: number; safeBottom: number;          // px reserved for the app's own interface (story bars, reply box, reel buttons)
  safeRight?: number;                           // px the app's buttons cover along the right edge (Reels, TikTok, Shorts)
  maxCaption: number; maxHashtags: number;      // 0 caption = text lives on the creative only
  secMin?: number; secMax?: number; note: string;
}

export const PLATFORMS: Platform[] = [
  { id: "ig-feed", name: "Instagram feed post", kind: "image", w: 1080, h: 1350, ratio: "4:5", safeTop: 48, safeBottom: 48, maxCaption: 2200, maxHashtags: 5, note: "Portrait 4:5 takes the most room in the feed; the profile grid cuts about 34 px off each side, so text stays clear of it." },
  { id: "ig-story", name: "Instagram story", kind: "image", w: 1080, h: 1920, ratio: "9:16", safeTop: 250, safeBottom: 340, maxCaption: 0, maxHashtags: 0, note: "Text stays clear of the name bar and the reply box; the call to action is a reply." },
  { id: "ig-reel", name: "Instagram reel", kind: "video", w: 1080, h: 1920, ratio: "9:16", safeTop: 270, safeBottom: 480, safeRight: 130, maxCaption: 2200, maxHashtags: 5, secMin: 8, secMax: 30, note: "Vertical, the question in the first 2 seconds; the caption and the buttons lie on the dark foot of the picture." },
  { id: "ig-story-video", name: "Instagram story (video)", kind: "video", w: 1080, h: 1920, ratio: "9:16", safeTop: 250, safeBottom: 340, maxCaption: 0, maxHashtags: 0, secMin: 5, secMax: 15, note: "Up to 15 seconds; text stays clear of the top and bottom bars." },
  { id: "fb-feed", name: "Facebook feed post", kind: "image", w: 1080, h: 1350, ratio: "4:5", safeTop: 48, safeBottom: 48, maxCaption: 5000, maxHashtags: 40, note: "Portrait 4:5 fills a phone screen; the old wide format shows at half the size." },
  { id: "fb-reel", name: "Facebook reel", kind: "video", w: 1080, h: 1920, ratio: "9:16", safeTop: 270, safeBottom: 480, safeRight: 130, maxCaption: 2200, maxHashtags: 30, secMin: 8, secMax: 30, note: "The same video as the Instagram reel." },
  { id: "fb-story", name: "Facebook story", kind: "image", w: 1080, h: 1920, ratio: "9:16", safeTop: 250, safeBottom: 340, maxCaption: 0, maxHashtags: 0, note: "Same safe zones as Instagram stories." },
  { id: "fb-story-video", name: "Facebook story (video)", kind: "video", w: 1080, h: 1920, ratio: "9:16", safeTop: 250, safeBottom: 340, maxCaption: 0, maxHashtags: 0, secMin: 5, secMax: 15, note: "Up to 15 seconds; same safe zones as Instagram stories." },
  { id: "yt-thumb", name: "YouTube thumbnail", kind: "image", w: 1280, h: 720, ratio: "16:9", safeTop: 40, safeBottom: 90, maxCaption: 100, maxHashtags: 3, note: "Few and big words; the duration badge covers the lower right." },
  { id: "yt-short", name: "YouTube Short", kind: "video", w: 1080, h: 1920, ratio: "9:16", safeTop: 270, safeBottom: 480, safeRight: 190, maxCaption: 100, maxHashtags: 3, secMin: 8, secMax: 60, note: "Vertical, up to 60 seconds; the buttons on the right are wider than on Instagram." },
  { id: "yt-video", name: "YouTube video", kind: "video", w: 1920, h: 1080, ratio: "16:9", safeTop: 60, safeBottom: 120, maxCaption: 100, maxHashtags: 3, secMin: 20, secMax: 90, note: "Landscape 16:9, 1080p." },
  { id: "linkedin", name: "LinkedIn post", kind: "image", w: 1080, h: 1350, ratio: "4:5", safeTop: 48, safeBottom: 48, maxCaption: 3000, maxHashtags: 80, note: "Portrait 4:5, laid out like a page of a spec sheet for importers." },
  { id: "tiktok", name: "TikTok video", kind: "video", w: 1080, h: 1920, ratio: "9:16", safeTop: 200, safeBottom: 480, safeRight: 140, maxCaption: 4000, maxHashtags: 90, secMin: 9, secMax: 45, note: "Vertical; the buttons on the right and the caption lie on the dark foot of the picture." },
  { id: "x-post", name: "X post", kind: "image", w: 1600, h: 900, ratio: "16:9", safeTop: 40, safeBottom: 40, maxCaption: 280, maxHashtags: 2, note: "Wide picture, 280 characters." },
  { id: "wa-status", name: "WhatsApp status", kind: "image", w: 1080, h: 1920, ratio: "9:16", safeTop: 200, safeBottom: 300, maxCaption: 0, maxHashtags: 0, note: "Seen by buyers who already have your number: the call to action is a reply." },
];
export const platformById = (id: PlatformId) => PLATFORMS.find((p) => p.id === id)!;

export type LangId = "en" | "id" | "ar" | "tr" | "de" | "nl" | "ko" | "ja";
export const LANGS: { id: LangId; name: string; rtl?: boolean; markets: string }[] = [
  { id: "en", name: "English", markets: "all" }, { id: "id", name: "Bahasa Indonesia", markets: "Indonesia" }, { id: "ar", name: "العربية (Arabic)", rtl: true, markets: "Saudi Arabia, UAE" },
  { id: "tr", name: "Türkçe", markets: "Turkey" }, { id: "de", name: "Deutsch", markets: "Germany" }, { id: "nl", name: "Nederlands", markets: "Netherlands" },
  { id: "ko", name: "한국어", markets: "South Korea" }, { id: "ja", name: "日本語", markets: "Japan" },
];

interface Pack { type: Record<Category, string>; tags: string[] }
/** Every post goes out with these languages in one caption, one under the other, English first (the owner's rule of 30 December 2026). Others can be chosen on the
 *  Schedule tab (ContentSettings.postLangs). */
export const POSTED: LangId[] = ["en", "ar", "tr", "de"];
/** Approved product names and hashtags. The Linguist checks captions against these names. */
const PACKS: Record<LangId, Pack> = {
  en: { type: { coconut: "Coconut shisha charcoal", "bbq-coconut": "Coconut shell BBQ charcoal", sawdust: "Sawdust charcoal", hardwood: "Hardwood lump charcoal" }, tags: ["charcoal", "shisha", "hookah", "bbq", "indonesia", "export"] },
  id: { type: { coconut: "Arang shisha batok kelapa", "bbq-coconut": "Arang BBQ batok kelapa", sawdust: "Arang serbuk gergaji", hardwood: "Arang kayu keras" }, tags: ["arang", "shisha", "hookah", "bbq", "indonesia", "ekspor"] },
  ar: { type: { coconut: "فحم الشيشة من قشور جوز الهند", "bbq-coconut": "فحم الشواء من قشور جوز الهند", sawdust: "فحم نشارة الخشب", hardwood: "فحم الخشب الصلب" }, tags: ["فحم_شيشة", "فحم_شواء", "shisha", "hookah", "فحم", "اندونيسيا", "تصدير"] },
  tr: { type: { coconut: "Hindistan cevizi kabuğu nargile kömürü", "bbq-coconut": "Hindistan cevizi kabuğu mangal kömürü", sawdust: "Talaş kömürü", hardwood: "Sert odun kömürü" }, tags: ["kömür", "nargile", "shisha", "mangal", "endonezya", "ihracat"] },
  de: { type: { coconut: "Kokosnussschalen-Shisha-Kohle", "bbq-coconut": "Kokosnussschalen-Grillkohle", sawdust: "Sägemehl-Kohle", hardwood: "Hartholzkohle (Stücke)" }, tags: ["Holzkohle", "Shisha", "Hookah", "Grillen", "Indonesien", "Export"] },
  nl: { type: { coconut: "Kokosschaal-shishakool", "bbq-coconut": "Kokosschaal-barbecuekool", sawdust: "Zaagselkool", hardwood: "Hardhoutskool" }, tags: ["houtskool", "shisha", "hookah", "bbq", "indonesie", "export"] },
  ko: { type: { coconut: "코코넛 껍질 시샤 숯", "bbq-coconut": "코코넛 껍질 바비큐 숯", sawdust: "톱밥 숯", hardwood: "경목 덩어리 숯" }, tags: ["숯", "시샤", "후카", "바베큐", "인도네시아", "수출"] },
  ja: { type: { coconut: "ココナッツ殻シーシャ炭", "bbq-coconut": "ココナッツ殻BBQ炭", sawdust: "おがくず炭", hardwood: "硬木の塊炭" }, tags: ["炭", "シーシャ", "水タバコ", "BBQ", "インドネシア", "輸出"] },
};
export const PACKS_FOR_REVIEW = PACKS;
export const SITE = "krakacoal.com";

export function captionCheck(text: string, s: Settings) { return claimsCheck(text, s); }
