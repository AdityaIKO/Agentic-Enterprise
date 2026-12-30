import { NextResponse } from "next/server";
import { audit, transact } from "@/lib/store";
import { contentSettings } from "@/lib/content/plan";
import { validTime } from "@/lib/routines";
import { PLATFORMS, LANGS, type LangId, type PlatformId } from "@/lib/agents/content";
import { LINE_IDS, isLine, type LineId } from "@/lib/content/lines";
import type { ContentSettings } from "@/lib/content/types";
import { canAuto } from "@/lib/content/channels";
import { switchOn } from "@/lib/content/autohelp";
import { applyAutopilot } from "@/lib/content/day";
import crypto from "node:crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const plat = (x: unknown): x is PlatformId => PLATFORMS.some((p) => p.id === x), lang = (x: unknown): x is LangId => LANGS.some((l) => l.id === x);
/** Content schedule and choices. Every field is checked; unknown values are ignored. "pair": a new Telegram pairing code. */
export async function PATCH(req: Request) {
  const b = (await req.json().catch(() => ({}))) as Partial<ContentSettings> & { pair?: boolean; unpair?: boolean; resetStyle?: boolean; standingOk?: boolean; autoOn?: string };
  const out = transact((s) => {
    const c = contentSettings(s);
    if (typeof b.on === "boolean") c.on = b.on;
    if (validTime(b.briefTime)) c.briefTime = b.briefTime; if (validTime(b.editTime)) c.editTime = b.editTime;
    if (typeof b.seconds === "number") c.seconds = Math.min(60, Math.max(8, Math.round(b.seconds)));
    if (lang(b.screenLang)) c.screenLang = b.screenLang;
    if (Array.isArray(b.platforms)) c.platforms = b.platforms.filter(plat);
    if (Array.isArray(b.autoPost)) c.autoPost = b.autoPost.filter((p): p is PlatformId => plat(p) && canAuto(p as PlatformId));
    if (typeof b.autoOn === "string" && switchOn(s, b.autoOn).length) c.autoPost = contentSettings(s).autoPost;   // one network, from "For you to post"
    if (b.perDay === 1 || b.perDay === 2) c.perDay = b.perDay;
    if (b.postTimes && typeof b.postTimes === "object") for (const [k, v] of Object.entries(b.postTimes)) if (plat(k) && validTime(v)) c.postTimes[k] = v;
    if (b.secondTimes && typeof b.secondTimes === "object") for (const [k, v] of Object.entries(b.secondTimes)) if (plat(k) && validTime(v)) c.secondTimes[k] = v;
    if (b.lineLangs && typeof b.lineLangs === "object") for (const [k, v] of Object.entries(b.lineLangs)) if (isLine(k) && Array.isArray(v)) c.lineLangs[k] = v.filter(lang).length ? v.filter(lang) : ["en"];
    if (Array.isArray(b.postLangs) && b.postLangs.filter(lang).length) c.postLangs = [...new Set(b.postLangs.filter(lang))].slice(0, 6); if (typeof b.coverDays === "number" && [0, 7, 14, 30].includes(b.coverDays)) c.coverDays = b.coverDays;
    if (Array.isArray(b.seasons)) c.seasons = b.seasons.filter((x) => x && typeof x.name === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x.from) && /^\d{4}-\d{2}-\d{2}$/.test(x.to)).slice(0, 20).map((x) => ({ name: x.name.slice(0, 80), lines: (x.lines ?? []).filter((l): l is LineId => LINE_IDS.includes(l as LineId)), from: x.from, to: x.to }));
    if (b.pair) c.telegram = { ...c.telegram, pairCode: String(crypto.randomInt(100000, 999999)) };
    if (b.unpair) c.telegram = {};
    if (b.resetStyle) delete c.style;
    const look = b.style?.params?.look; if (!b.resetStyle && (look === "soft" || look === "box")) c.style = { params: { ...(c.style?.params ?? {}), look }, notes: c.style?.notes ?? [] };
    // the standing OK is given and taken with its own button, never by saving the rest of the form
    if (b.standingOk === true && !c.autopilot) { c.autopilot = { at: new Date().toISOString(), by: "owner" }; c.autoPost = [...new Set([...(c.autoPost ?? []), ...c.platforms.filter(canAuto)])]; audit(s, "owner", "content.autopilot.on", "What passes every required check is posted without asking. Switched on by the owner."); }
    if (b.standingOk === false && c.autopilot) { delete c.autopilot; audit(s, "owner", "content.autopilot.off", "Every post waits for the owner's OK again."); }
    s.settings.content = c; if (b.standingOk === true) applyAutopilot(s); return c;
  });
  return NextResponse.json({ settings: { ...out, telegram: { paired: !!out.telegram?.chatId, pairCode: out.telegram?.pairCode } } });
}
