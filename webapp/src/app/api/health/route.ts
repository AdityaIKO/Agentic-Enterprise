import { NextResponse } from "next/server";
import { aiConfig, aiLog, aiUsage, routingTable } from "@/lib/ai/gateway";
import { load, auditIntact } from "@/lib/store";
import { summary } from "@/lib/agents/reliability";

export const dynamic = "force-dynamic";
/** For an uptime monitor and for Division 7. No keys, no business figures. ok is false when Division 7 has a critical finding or the audit chain is broken. */
export function GET() {
  const s = load(); const cfg = aiConfig(); const rel = summary(s.reliability?.findings ?? []), intact = auditIntact(s);
  return NextResponse.json({ ok: intact && rel.critical === 0, llm: Boolean(cfg), model: cfg?.model ?? null, roles: routingTable(cfg).map((r) => ({ role: r.role, model: r.model })), auditIntact: intact,
    pendingProposals: s.proposals.filter((p) => p.status === "pending").length, reliability: { lastRun: s.reliability?.lastRun ?? null, ...rel }, ai: aiUsage(aiLog()) });
}
