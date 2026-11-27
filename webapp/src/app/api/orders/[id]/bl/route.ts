import { NextResponse } from "next/server";
import { transact } from "@/lib/store";
import { reviewBl } from "@/lib/agents/blcheck";

export const dynamic = "force-dynamic";

/** Check a pasted B/L draft against the order and the booking. Files one proposal; changes nothing else. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params, b = (await req.json()) as { text?: string };
  try { const c = transact((s) => reviewBl(s, id, String(b.text ?? "").slice(0, 20000))); return NextResponse.json({ ok: true, accept: c.accept, findings: c.findings }); }
  catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 400 }); }
}
