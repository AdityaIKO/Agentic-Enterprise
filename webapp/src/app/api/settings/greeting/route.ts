import { NextResponse } from "next/server";
import { load, transact, audit } from "@/lib/store";
import { greetSettings, checkGreeting, DEFAULT_GREETINGS, type GreetVariant } from "@/lib/leads/greet";
import { canSend } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

/** The automatic first WhatsApp reply: current wording, whether it is on, whether sending is set up. */
export async function GET() { return NextResponse.json({ ...greetSettings(load()), canSend: canSend(), defaults: DEFAULT_GREETINGS }); }

/** Save the wording and the on/off switch. Each variant must pass the checks (no digits, currency or promises); saving counts as the owner's approval. */
export async function POST(req: Request) {
  const b = (await req.json()) as { on?: boolean; variants?: GreetVariant[] };
  const variants = (b.variants ?? []).map((v) => ({ lang: String(v.lang ?? "").toLowerCase().replace(/[^a-z-]/g, "").slice(0, 8), label: String(v.label ?? "").slice(0, 40), text: String(v.text ?? "").trim() })).filter((v) => v.lang && v.text);
  if (!variants.length) return NextResponse.json({ error: "Keep at least one wording." }, { status: 400 });
  if (new Set(variants.map((v) => v.lang)).size !== variants.length) return NextResponse.json({ error: "One wording per language code." }, { status: 400 });
  for (const v of variants) { const bad = checkGreeting(v.text); if (bad) return NextResponse.json({ error: `${v.label || v.lang}: ${bad}` }, { status: 400 }); }
  const on = !!b.on;
  transact((s) => { s.settings.waGreet = { on, variants, approvedAt: new Date().toISOString() }; audit(s, "owner", "wa.greeting_saved", `automatic first reply ${on ? "ON" : "off"}, ${variants.map((v) => v.lang).join(", ")}`); });
  return NextResponse.json({ ok: true, on, canSend: canSend() });
}
