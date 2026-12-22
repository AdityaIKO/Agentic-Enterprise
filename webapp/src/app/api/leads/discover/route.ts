import { NextResponse } from "next/server";
import { load } from "@/lib/store";
import { canProspect, prospect } from "@/lib/sales/run";
import { MARKETS } from "@/lib/sales/markets";

export const dynamic = "force-dynamic";
/** Looks for new buyers and waits for the result. The Leads page uses /api/sales, which works in the background; this route stays for scripts. */
export async function POST(req: Request) {
  if (!canProspect()) return NextResponse.json({ error: "Finding buyers needs your plan (AI_PROVIDER=plan in webapp/.env) or a search key (BRAVE_SEARCH_API_KEY). Until then use Import (LinkedIn Sales Navigator / trade-data exports)." }, { status: 400 });
  const { markets } = (await req.json().catch(() => ({}))) as { markets?: string[] }, wanted = (markets?.length ? markets : load().settings.priorityMarkets).filter((x) => MARKETS.some((m) => m.name === x)).slice(0, 3);
  const r = await prospect("owner", {}, { markets: wanted });
  return NextResponse.json({ added: r.runs.reduce((a, x) => a + x.kept.length, 0), queries: r.runs.length, drafts: r.drafts, errors: r.error ? [r.error] : r.runs.flatMap((x) => (x.note ? [x.note] : [])) });
}
