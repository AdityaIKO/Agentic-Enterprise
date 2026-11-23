import { NextResponse } from "next/server";
import { transact } from "@/lib/store";
import { decideRule } from "@/lib/feedback";

export const dynamic = "force-dynamic";

/** The owner confirms a learned rule (it goes into that agent's brief) or dismisses it. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { decision } = (await req.json()) as { decision: "active" | "dismissed" };
  if (decision !== "active" && decision !== "dismissed") return NextResponse.json({ error: "decision must be active or dismissed" }, { status: 400 });
  try { return NextResponse.json({ ok: true, rule: transact((s) => decideRule(s, id, decision)) }); }
  catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 400 }); }
}
