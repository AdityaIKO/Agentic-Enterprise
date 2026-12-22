import { NextResponse } from "next/server";
import { load, transact, audit } from "@/lib/store";
import { gleifLookup, scoreLead } from "@/lib/agents/leads";

export const dynamic = "force-dynamic";

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const l0 = load().leads.find((x) => x.id === id);
  if (!l0) return NextResponse.json({ error: "not found" }, { status: 404 });
  const v = await gleifLookup(l0.companyName.replace(/\(SAMPLE\)/i, "").trim(), l0.country);      // the slow part happens outside the transaction
  transact((s) => {
    const l = s.leads.find((x) => x.id === id); if (!l) return;
    l.verification = v;
    if (v.found && v.legalName) { l.legalName = v.legalName; if (l.status === "new") l.status = "verified"; }
    Object.assign(l, scoreLead(l, s.settings));
    audit(s, "Lead finder", "lead.verified", `${l.id} ${v.found ? "LEI " + v.lei : v.note}`);
  });
  return NextResponse.json({ found: v.found, note: v.note });
}
