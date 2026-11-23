import { NextResponse } from "next/server";
import { transact, audit } from "@/lib/store";
import { getLead, syncLeads } from "@/lib/agents/registry";

export const dynamic = "force-dynamic";

/** Links an inquiry or an order the registry could not match to a lead, by the owner's choice. */
export async function POST(req: Request) {
  const b = (await req.json()) as { kind: "inquiry" | "order"; id: string; leadId: string };
  try {
    transact((s) => {
      const r = getLead(s, b.leadId); if (!r) throw new Error("lead not found");
      const x = b.kind === "order" ? s.orders.find((o) => o.id === b.id) : s.inquiries.find((i) => i.id === b.id);
      if (!x) throw new Error(`${b.kind} not found`);
      x.leadId = r.id; if (b.kind === "order" && r.buyerId) (x as { buyerId?: string }).buyerId ??= r.buyerId;
      audit(s, "owner", "lead.linked", `${b.kind} ${b.id} -> ${r.id}`);
      syncLeads(s);
    });
    return NextResponse.json({ ok: true });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 400 }); }
}
