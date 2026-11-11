import { NextResponse } from "next/server";
import { aiConfig, aiLog, aiUsage } from "@/lib/ai/gateway";
import { load, auditIntact } from "@/lib/store";

export const dynamic = "force-dynamic";
export function GET() {
  const s = load(); const cfg = aiConfig();
  return NextResponse.json({ ok: true, llm: Boolean(cfg), model: cfg?.model ?? null, auditIntact: auditIntact(s), pendingProposals: s.proposals.filter((p) => p.status === "pending").length, ai: aiUsage(aiLog()) });
}
