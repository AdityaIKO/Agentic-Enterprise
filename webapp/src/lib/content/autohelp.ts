/** Why a post still comes to the owner although KCMAS could upload it, one line per network. Read from the settings and the names of the lines in
 *  webapp/.env; no value of a key is looked at or shown. */
import fs from "node:fs";
import path from "node:path";
import { platformById, type PlatformId } from "../agents/content";
import { canAuto, NET, NET_NAME, type Connected, type Net } from "./channels";
import type { ContentSettings } from "./types";

export interface AutoHelp { net: Net; name: string; state: "on" | "off" /* connected, not switched on */ | "restart" /* saved, but KCMAS still runs with the old settings */ | "connect"; places: string[]; missing?: string }
const META = ["META_TOKEN", "META_PAGE_ID", "PUBLIC_BASE_URL"] as const;
/** Which of the three Meta lines are filled in. The older name of the token counts too. */
export function filled(env: Record<string, string | undefined>) { return META.filter((k) => !!(env[k] || (k === "META_TOKEN" ? env.META_ADS_TOKEN : ""))?.trim()); }
export function envFile(file = process.env.ENV_FILE || path.join(process.cwd(), ".env")): Record<string, string> { try { return Object.fromEntries([...fs.readFileSync(file, "utf8").matchAll(/^\s*([A-Z_]+)=[ \t]*(.*)$/gm)].map((m) => [m[1], m[2].trim().replace(/^(["'])(.*)\1$/, "$2")])); } catch { return {}; } }

export function autoHelp(cfg: Pick<ContentSettings, "platforms" | "autoPost">, ready: Connected, env: Record<string, string | undefined> = process.env, saved: Record<string, string> = envFile()): AutoHelp[] {
  const by = new Map<Net, PlatformId[]>(); for (const p of cfg.platforms.filter(canAuto)) by.set(NET[p]!, [...(by.get(NET[p]!) ?? []), p]);
  return [...by].flatMap(([net, ps]): AutoHelp[] => {
    const base = { net, name: NET_NAME[net] }, names = (l: PlatformId[]) => l.map((p) => platformById(p).name);
    if (ready[net]) { const off = ps.filter((p) => !cfg.autoPost?.includes(p)); return [{ ...base, state: off.length ? "off" : "on", places: names(off.length ? off : ps) }]; }
    if (net === "linkedin") return [];                                                                  // the owner posts there himself, by choice
    if (net === "meta") { const has = filled(saved); if (has.length === META.length) return [{ ...base, state: "restart", places: names(ps) }]; if (has.length || filled(env).length) return [{ ...base, state: "connect", places: names(ps), missing: META.filter((k) => !has.includes(k)).map((k) => ({ META_TOKEN: "the token", META_PAGE_ID: "the Facebook Page", PUBLIC_BASE_URL: "the web address of KCMAS" })[k]).join(" and ") }]; }
    return [{ ...base, state: "connect", places: names(ps) }];
  });
}
