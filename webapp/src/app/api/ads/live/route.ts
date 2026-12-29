import { NextResponse } from "next/server";
import { audit, load, transact } from "@/lib/store";
import { syncMeta } from "@/lib/ads/meta";
import { googleKey } from "@/lib/ads/google";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Buttons on the Marketing page: ask Meta now, pick the ad account, make a new key for the Google Ads script. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { act?: string; account?: string };
  if (b.act === "account") { const known = load().ads?.live?.meta?.accounts?.find((x) => x.id === b.account); if (!known) return NextResponse.json({ error: "KCMAS does not know this ad account." }, { status: 400 }); transact((s) => { (s.ads ??= { imports: [], rows: [] }).account = known.id; audit(s, "owner", "ads.account", `Meta ad account: ${known.name}`); }); }
  if (b.act === "account" || b.act === "meta") { const r = await syncMeta(); return r.ok ? NextResponse.json({ ...r, note: r.rows ? `Up to date: ${r.rows} rows from Meta` : "Meta answered: no ads ran in this time" }) : NextResponse.json({ error: r.error }, { status: 502 }); }
  if (b.act === "key") { googleKey(true); transact((s) => audit(s, "owner", "ads.key", "new key for the Google Ads script: the old script no longer gets in")); return NextResponse.json({ ok: true }); }
  return NextResponse.json({ error: "act must be meta, account or key" }, { status: 400 });
}
