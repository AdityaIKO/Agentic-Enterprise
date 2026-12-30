import { NextResponse } from "next/server";
import { transact, audit } from "@/lib/store";
import { scoreLead } from "@/lib/agents/leads";
import { syncLeads } from "@/lib/agents/registry";
import { actorOf } from "@/lib/auth/session";
import { isAddress } from "@/lib/mail/box";
import { setStand } from "@/lib/sales/contact";
import type { Lead } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const STATUS: Lead["status"][] = ["new", "verified", "contacted", "replied", "rfq", "won", "lost", "skip"];

/** What the owner changes on a company: where it stands (sales/contact.ts), its contact details, his notes. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, b = (await req.json().catch(() => ({}))) as Record<string, string>, who = actorOf(req.headers);
  try {
    if (b.status !== undefined && !STATUS.includes(b.status as Lead["status"])) throw new Error("Unknown status"); const mail = typeof b.email === "string" ? b.email.trim().toLowerCase() : undefined; if (mail && !isAddress(mail)) throw new Error("This is not a complete e-mail address");
    const next = transact((s) => {
      const l = s.leads.find((x) => x.id === id); if (!l) return null;
      for (const k of ["notes", "contactName", "contactTitle", "linkedinUrl", "website", "type", "legalName", "country"] as const) if (typeof b[k] === "string") (l as unknown as Record<string, string>)[k] = b[k];
      if (mail !== undefined) { l.email = mail || undefined; if (mail && l.prospect) l.prospect.emailSeen = true; }                                     // he found it himself: seen
      if (b.status) setStand(s, l, b.status as Lead["status"], who); Object.assign(l, scoreLead(l, s.settings)); syncLeads(s);
      audit(s, who, "lead.updated", `${l.id} ${Object.keys(b).join(",")}`); return { status: l.status, nextAction: l.nextAction };
    });
    return next ? NextResponse.json({ ok: true, ...next }) : NextResponse.json({ error: "not found" }, { status: 404 });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 400 }); }
}
