import { NextResponse } from "next/server";
import { transact } from "@/lib/store";
import { receivables } from "@/lib/agents/finance";
import { proposeReminder } from "@/lib/sales/steps";

export const dynamic = "force-dynamic";

export async function POST() {
  const created = transact((s) => { let n = 0; for (const r of receivables(s)) if (r.status !== "later" && !s.proposals.some((p) => p.status === "pending" && p.action.type === "send_reminder" && (p.action.data as { invoiceId?: string }).invoiceId === r.invoice.id)) { proposeReminder(s, r); n++; } return n; });
  return NextResponse.json({ created });
}
