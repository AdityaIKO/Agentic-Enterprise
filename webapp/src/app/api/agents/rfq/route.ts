import { NextResponse } from "next/server";
import { load, save } from "@/lib/store";
import { intakeMessage } from "@/lib/agents/intake";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const { text, channel } = (await req.json()) as { text?: string; channel?: "email" | "whatsapp" | "web-form" };
  if (!text || text.trim().length < 10) return NextResponse.json({ error: "Paste the buyer's message (at least a sentence)." }, { status: 400 });
  const s = load();
  const inq = await intakeMessage(s, text, channel ?? "unknown");
  save(s);
  return NextResponse.json({ id: inq.id });
}
