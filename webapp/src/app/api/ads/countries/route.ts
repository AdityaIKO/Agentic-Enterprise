import { NextResponse } from "next/server";
import { transact, audit } from "@/lib/store";

export const dynamic = "force-dynamic";

/** The countries a campaign targets, used to tell which inbound leads it brought. */
export async function POST(req: Request) {
  const b = (await req.json()) as { campaign?: string; countries?: string };
  if (!b.campaign) return NextResponse.json({ error: "campaign missing" }, { status: 400 });
  const list = (b.countries ?? "").split(",").map((x) => x.trim()).filter(Boolean).slice(0, 40);
  transact((s) => { const a = (s.ads ??= { imports: [], rows: [] }); (a.countries ??= {})[b.campaign!] = list; if (!(a.own ??= []).includes(b.campaign!)) a.own.push(b.campaign!); audit(s, "owner", "ads.countries", `${b.campaign}: ${list.join(", ") || "(none)"}`); });
  return NextResponse.json({ ok: true, countries: list });
}
