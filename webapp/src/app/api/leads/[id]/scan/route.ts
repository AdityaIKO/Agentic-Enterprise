import { NextResponse } from "next/server";
import { load, transact, audit } from "@/lib/store";
import { scanWebsite, scoreLead } from "@/lib/agents/leads";

export const dynamic = "force-dynamic";

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const l0 = load().leads.find((x) => x.id === id);
  if (!l0) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!l0.website) return NextResponse.json({ error: "This lead has no website to scan." }, { status: 400 });
  const scan = await scanWebsite(l0.website);                            // the slow part happens outside the transaction
  transact((s) => {
    const l = s.leads.find((x) => x.id === id); if (!l) return;
    l.scan = scan; if (scan.ok && !l.email && scan.emails[0]) l.email = scan.emails[0];
    Object.assign(l, scoreLead(l, s.settings));
    audit(s, "Lead finder", "lead.scanned", `${l.id} ${scan.ok ? "ok" : scan.note}`);
  });
  return NextResponse.json({ ok: scan.ok, note: scan.note });
}
