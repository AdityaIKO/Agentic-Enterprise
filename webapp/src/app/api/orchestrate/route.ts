import { NextResponse } from "next/server";
import { load, audit, save } from "@/lib/store";
import { delegate } from "@/lib/agents/orchestrator";
import { runAuto } from "@/lib/agents/actionPolicy";

export const dynamic = "force-dynamic";

/** Orchestrator: who should handle this request? Routing is an auto-tier action (no side effects); the chosen agent still has to file a proposal for anything that commits. */
export async function POST(req: Request) {
  const { text } = (await req.json().catch(() => ({}))) as { text?: string };
  if (!text?.trim()) return NextResponse.json({ error: "text required" }, { status: 400 });
  const s = load();
  const r = runAuto(s, "Orchestrator", "route", () => delegate(s, text), text.slice(0, 80));
  save(s);
  return NextResponse.json(r);
}
