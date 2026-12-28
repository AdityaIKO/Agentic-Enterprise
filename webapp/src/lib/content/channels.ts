/** The places a post can go, pure and safe for the browser: which ones KCMAS can upload to, through which connection, and which share one file. */
import type { PlatformId } from "../agents/content";

export type Net = "meta" | "youtube" | "linkedin";
export type Connected = Record<Net, boolean>;
/** Channels with an official way to upload. WhatsApp has none for a status; TikTok shows uploads of a small own app to nobody until it passes their audit; X charges per post. */
export const NET: Partial<Record<PlatformId, Net>> = {
  "ig-feed": "meta", "ig-reel": "meta", "ig-story": "meta", "ig-story-video": "meta", "fb-feed": "meta", "fb-reel": "meta", "fb-story": "meta", "fb-story-video": "meta",
  "yt-short": "youtube", "yt-video": "youtube", linkedin: "linkedin",
};
export const NET_NAME: Record<Net, string> = { meta: "Facebook and Instagram", youtube: "YouTube", linkedin: "LinkedIn" };
export const canAuto = (p: PlatformId) => !!NET[p];
/** Same size, same free areas: the file made for one is used for the other as it is. */
export const TWIN: Partial<Record<PlatformId, PlatformId>> = { "fb-reel": "ig-reel", "fb-story": "ig-story", "fb-story-video": "ig-story-video" };
export const NOBODY: Connected = { meta: false, youtube: false, linkedin: false };
