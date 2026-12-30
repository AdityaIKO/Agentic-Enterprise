/** YouTube and LinkedIn through the owner's own small apps, server only. The keys come from npm run youtube:setup and npm run linkedin:setup and stay in
 *  data/social.json on this computer (readable for this user only, never in git, never in a log). Facebook and Instagram are in publish.ts. */
import { netCode } from "../reach";
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "./media";
import { metaConfig } from "../meta/graph";
import type { Connected } from "./channels";

export interface YouTubeKeys { clientId: string; clientSecret: string; refreshToken: string; since: string }
export interface LinkedInKeys { clientId: string; clientSecret: string; accessToken: string; refreshToken?: string; endsAt: string; author: string; name: string }
interface Social { youtube?: YouTubeKeys; linkedin?: LinkedInKeys }
export const SOCIAL_FILE = () => process.env.SOCIAL_FILE || path.join(DATA_DIR, "social.json");
export function readSocial(): Social { try { return JSON.parse(fs.readFileSync(SOCIAL_FILE(), "utf8")) as Social; } catch { return {}; } }
export function saveSocial(p: Social) { const f = SOCIAL_FILE(), tmp = `${f}.new`; fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(tmp, JSON.stringify({ ...readSocial(), ...p }, null, 1), { mode: 0o600 }); fs.renameSync(tmp, f); }

/** What KCMAS can upload to right now. */
export function connections(env: Record<string, string | undefined> = process.env, now = Date.now()): Connected {
  const s = readSocial(); return { meta: !!metaConfig(env)?.pageId && !!env.PUBLIC_BASE_URL, youtube: !!s.youtube, linkedin: !!s.linkedin && (!!s.linkedin.refreshToken || Date.parse(s.linkedin.endsAt) > now) };
}
/** Days until the LinkedIn permission ends, when it cannot renew itself. */
export function linkedinDaysLeft(now = Date.now()): number | null { const l = readSocial().linkedin; return !l || l.refreshToken ? null : Math.floor((Date.parse(l.endsAt) - now) / 86400000); }

/** A post that did not go out. retry: nothing can have been published yet, so trying again cannot post it twice. */
export class PostError extends Error { constructor(message: string, public retry = false, public wait?: number /* minutes before the next try */, public look?: string /* it may be out although an error came back: look for it there first */, public offline = false /* the network was not reached at all, nothing went out */) { super(message); } }
export type Http = (url: string, init: { method: string; headers?: Record<string, string>; body?: string | Uint8Array }) => Promise<{ status: number; headers: { get(n: string): string | null }; text(): Promise<string> }>;
const net: Http = (url, init) => fetch(url, { ...init, body: init.body as BodyInit | undefined, signal: AbortSignal.timeout(10 * 60000) });
const parse = (t: string): any => { try { return JSON.parse(t); } catch { return {}; } };
const said = (j: any, t: string) => String(j?.error?.message ?? j?.error_description ?? j?.message ?? j?.error ?? t ?? "").replace(/\s+/g, " ").slice(0, 200);
/** One call. before: nothing is published by this call, so a failure may be tried again (unless the service says the request itself is wrong). */
async function call(http: Http, who: string, url: string, init: Parameters<Http>[1], before: boolean) {
  let r: Awaited<ReturnType<Http>>; try { r = await http(url, init); } catch (e) { throw new PostError(`${who} could not be reached (${netCode(e) ?? (e as Error).message.slice(0, 80)})`, before, before ? 10 : undefined, undefined, before && !!netCode(e)); }
  const t = await r.text().catch(() => ""), j = parse(t); if (r.status >= 400) throw new PostError(`${who}: ${said(j, t) || `HTTP ${r.status}`}`, before && (r.status >= 500 || r.status === 429)); return { r, j };
}
const form = (o: Record<string, string>) => ({ method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(o).toString() });

// ---------------------------------------------------------------- YouTube
export async function youtubeToken(y: Pick<YouTubeKeys, "clientId" | "clientSecret" | "refreshToken">, http: Http = net): Promise<string> {
  try { const { j } = await call(http, "YouTube", "https://oauth2.googleapis.com/token", form({ client_id: y.clientId, client_secret: y.clientSecret, refresh_token: y.refreshToken, grant_type: "refresh_token" }), true); return String(j.access_token ?? ""); }
  catch (e) { if (/invalid_grant|expired or revoked/i.test((e as Error).message)) throw new PostError("YouTube has ended the permission. Run npm run youtube:setup again. (If your Google app has the audience \"External\", it must be \"In production\", else this happens every 7 days.)"); throw e; }
}
/** Uploads one video as a public video. A vertical one of up to 3 minutes becomes a Short by itself. */
export async function postYouTube(file: string, o: { title: string; description: string }, http: Http = net, y = readSocial().youtube): Promise<{ id: string; url: string }> {
  if (!y) throw new PostError("YouTube is not connected. Run npm run youtube:setup."); const token = await youtubeToken(y, http), data = fs.readFileSync(file), clean = (t: string) => t.replace(/[<>]/g, "");
  const { r } = await call(http, "YouTube", "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json; charset=UTF-8", "x-upload-content-type": "video/mp4", "x-upload-content-length": String(data.length) },
    body: JSON.stringify({ snippet: { title: clean(o.title).replace(/\s+/g, " ").trim().slice(0, 100) || "KrakaCoal", description: clean(o.description).slice(0, 4900), categoryId: "22" }, status: { privacyStatus: "public", selfDeclaredMadeForKids: false } }) }, true);
  const to = r.headers.get("location"); if (!to) throw new PostError("YouTube did not open the upload", true);
  const { j } = await call(http, "YouTube", to, { method: "PUT", headers: { "content-type": "video/mp4" }, body: data }, false);
  if (!j.id) throw new PostError("YouTube took the video but did not say where it is. Look on the channel before posting it again.");
  const seen = j.status?.privacyStatus; if (seen && seen !== "public") throw new PostError(`YouTube keeps the video ${seen}: https://studio.youtube.com/video/${j.id}/edit. Set it to public there.`);
  return { id: j.id, url: `https://www.youtube.com/watch?v=${j.id}` };
}

// ---------------------------------------------------------------- LinkedIn
const LI = "https://api.linkedin.com", VERSION = () => process.env.LINKEDIN_VERSION || "202611";
async function linkedinToken(l: LinkedInKeys, http: Http): Promise<string> {
  if (Date.parse(l.endsAt) > Date.now() + 3 * 86400000) return l.accessToken;
  if (!l.refreshToken) { if (Date.parse(l.endsAt) > Date.now()) return l.accessToken; throw new PostError("The LinkedIn permission has ended (it lasts 60 days). Run npm run linkedin:setup again."); }
  const { j } = await call(http, "LinkedIn", "https://www.linkedin.com/oauth/v2/accessToken", form({ grant_type: "refresh_token", refresh_token: l.refreshToken, client_id: l.clientId, client_secret: l.clientSecret }), true);
  const n = { ...l, accessToken: String(j.access_token), endsAt: new Date(Date.now() + Number(j.expires_in ?? 0) * 1000).toISOString(), refreshToken: j.refresh_token ?? l.refreshToken }; saveSocial({ linkedin: n }); return n.accessToken;
}
/** LinkedIn reads some characters of a page post as commands; a backslash makes them plain. A # in front of a word stays: it is a hashtag. */
export const littleText = (t: string) => t.replace(/[\\|{}@[\]()<>*_~]/g, (c) => `\\${c}`).replace(/#(?![\p{L}\p{N}])/gu, "\\#");
/** Posts one picture on the owner's profile, or on the company page once LinkedIn has approved the app for that. */
export async function postLinkedIn(file: string, text: string, http: Http = net, l = readSocial().linkedin): Promise<{ id: string; url: string }> {
  if (!l) throw new PostError("LinkedIn is not connected. Run npm run linkedin:setup."); const token = await linkedinToken(l, http), page = l.author.startsWith("urn:li:organization:"), data = fs.readFileSync(file);
  const h = { authorization: `Bearer ${token}`, "content-type": "application/json", "x-restli-protocol-version": "2.0.0", ...(page ? { "linkedin-version": VERSION() } : {}) }, json = (b: unknown) => ({ method: "POST", headers: h, body: JSON.stringify(b) });
  const reg = page ? (await call(http, "LinkedIn", `${LI}/rest/images?action=initializeUpload`, json({ initializeUploadRequest: { owner: l.author } }), true)).j.value
    : (await call(http, "LinkedIn", `${LI}/v2/assets?action=registerUpload`, json({ registerUploadRequest: { recipes: ["urn:li:digitalmediaRecipe:feedshare-image"], owner: l.author, serviceRelationships: [{ relationshipType: "OWNER", identifier: "urn:li:userGeneratedContent" }] } }), true)).j.value;
  const to = page ? reg?.uploadUrl : reg?.uploadMechanism?.["com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest"]?.uploadUrl, media = page ? reg?.image : reg?.asset; if (!to || !media) throw new PostError("LinkedIn did not open the upload", true);
  await call(http, "LinkedIn", to, { method: "PUT", headers: { authorization: `Bearer ${token}`, "content-type": "image/jpeg" }, body: data }, true);
  const { r, j } = await call(http, "LinkedIn", page ? `${LI}/rest/posts` : `${LI}/v2/ugcPosts`, json(page
    ? { author: l.author, commentary: littleText(text), visibility: "PUBLIC", distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] }, content: { media: { id: media, altText: text.split("\n")[0].slice(0, 120) } }, lifecycleState: "PUBLISHED", isReshareDisabledByAuthor: false }
    : { author: l.author, lifecycleState: "PUBLISHED", specificContent: { "com.linkedin.ugc.ShareContent": { shareCommentary: { text }, shareMediaCategory: "IMAGE", media: [{ status: "READY", media }] } }, visibility: { "com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC" } }), false);
  const id = r.headers.get("x-restli-id") ?? j.id; if (!id) throw new PostError("LinkedIn took the post but did not say where it is. Look on LinkedIn before posting it again."); return { id, url: `https://www.linkedin.com/feed/update/${id}` };
}
