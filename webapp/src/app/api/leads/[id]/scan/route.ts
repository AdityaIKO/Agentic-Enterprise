import { NextResponse } from "next/server";
import { load, transact, audit } from "@/lib/store";
import { scanWebsite, scoreLead } from "@/lib/agents/leads";
import { checkCandidate } from "@/lib/sales/verify";

export const dynamic = "force-dynamic";

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const l0 = load().leads.find((x) => x.id === id);
  if (!l0) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!l0.website) return NextResponse.json({ error: "This lead has no website to scan." }, { status: 400 });
  const [scan, more] = await Promise.all([scanWebsite(l0.website), checkCandidate({ name: l0.companyName, website: l0.website, evidenceUrl: "", email: "", basedIn: "", type: l0.type as never, evidence: "", fit: "possible" }).catch(() => null)]);   // the slow part happens outside the transaction; the second also opens their contact page and imprint
  transact((s) => {
    const l = s.leads.find((x) => x.id === id); if (!l) return;
    l.scan = { ...scan, emails: [...new Set([...scan.emails, ...(more?.scan?.emails ?? [])])].slice(0, 3) }; const found = more?.email ?? scan.emails[0]; if (!l.email && found) { l.email = found; if (l.prospect) l.prospect.emailSeen = true; }
    Object.assign(l, scoreLead(l, s.settings));
    audit(s, "Lead finder", "lead.scanned", `${l.id} ${scan.ok ? "ok" : scan.note}`);
  });
  return NextResponse.json({ ok: scan.ok, note: scan.note, email: load().leads.find((x) => x.id === id)?.email });
}
