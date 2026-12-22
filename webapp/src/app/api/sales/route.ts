import { NextResponse } from "next/server";
import { load, transact, audit } from "@/lib/store";
import { canProspect, prospect, prospectingNow } from "@/lib/sales/run";
import { sales, settingsOf } from "@/lib/sales/prospect";
import { MARKETS } from "@/lib/sales/markets";
import { setAutopilot } from "@/lib/sales/autopilot";
import type { AutopilotSettings } from "@/lib/sales/types";

export const dynamic = "force-dynamic";
const view = () => { const s = load(); return { ready: canProspect(), running: prospectingNow(), settings: settingsOf(s), runs: [...(s.sales?.prospecting?.runs ?? [])].reverse().slice(0, 10) }; };
export function GET() { return NextResponse.json(view()); }
/** run: look for buyers now, in the background (it takes one to four minutes); optional market. settings: when and how much. autopilot: which next steps are prepared by themselves. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { action?: string; market?: string; settings?: Record<string, unknown> };
  if (b.action === "run") {
    if (!canProspect()) return NextResponse.json({ error: "Finding buyers needs your plan (AI_PROVIDER=plan in webapp/.env, then npm run doctor) or a search key (BRAVE_SEARCH_API_KEY)." }, { status: 400 });
    if (prospectingNow()) return NextResponse.json({ error: "A search is already running." }, { status: 409 });
    if (b.market && !MARKETS.some((m) => m.name === b.market)) return NextResponse.json({ error: `Unknown market. Choose one of: ${MARKETS.map((m) => m.name).join(", ")}` }, { status: 400 });
    void prospect("owner", {}, { markets: b.market ? [b.market] : undefined }).catch((e) => transact((s) => audit(s, "Buyer researcher", "prospects.failed", String(e instanceof Error ? e.message : e).slice(0, 200))));
    return NextResponse.json({ started: true });
  }
  if (b.action === "settings") {
    const v = b.settings ?? {};
    transact((s) => { const p = (sales(s).prospecting ??= { runs: [] }), cur = settingsOf(s); p.settings = { ...cur, ...(typeof v.on === "boolean" ? { on: v.on } : {}), ...(typeof v.time === "string" ? { time: v.time } : {}), ...(Number.isInteger(v.searches) ? { searches: v.searches as number } : {}), ...(Number.isInteger(v.drafts) ? { drafts: v.drafts as number } : {}), ...(Array.isArray(v.markets) ? { markets: v.markets.map(String) } : {}) }; p.settings = settingsOf(s); audit(s, "owner", "prospects.settings", `${p.settings.on ? `daily at ${p.settings.time}, ${p.settings.searches} searches, ${p.settings.drafts} drafts` : "off"}`); });
    return NextResponse.json(view());
  }
  if (b.action === "autopilot") return NextResponse.json({ autopilot: transact((s) => setAutopilot(s, (b.settings ?? {}) as Partial<AutopilotSettings>)) });
  return NextResponse.json({ error: "unknown action" }, { status: 400 });
}
