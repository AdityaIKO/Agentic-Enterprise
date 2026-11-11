import { NextResponse } from "next/server";
import { emit } from "@/lib/agents/bus";
import { load, save, uid, audit } from "@/lib/store";
import { readFreightText, addRates } from "@/lib/agents/freight";

export const dynamic = "force-dynamic";

/** Paste a forwarder message; quotes are read (rules, then model for gaps) and stored with today's date. */
export async function POST(req: Request) {
  const { text } = (await req.json().catch(() => ({}))) as { text?: string };
  if (!text || text.trim().length < 8) return NextResponse.json({ error: "Paste the forwarder's quote (for example: Hamburg 40ft USD 3,450 valid until 30 Nov)." }, { status: 400 });
  const s = load(); const today = new Date().toISOString().slice(0, 10);
  const r = await readFreightText(text, today);
  const n = addRates(s, [...r.rules.map((x) => ({ ...x, source: "forwarder-text" as const })), ...r.model.map((x) => ({ ...x, source: "model-read" as const }))], uid);
  emit(s, "freight.rate_added", "Logistics agent", { n });
  audit(s, "Logistics agent", "freight.added", `${n} quote(s): ${r.rules.length} by rules, ${r.model.length} by model`);
  save(s);
  return NextResponse.json({ added: n, byRules: r.rules.length, byModel: r.model.length });
}
