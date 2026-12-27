import { NextResponse } from "next/server";
import { commandNow } from "@/lib/command/now";
import { CHAT_MAX, talk } from "@/lib/command/chat";
import { clientKey, limited } from "@/lib/office/limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** One message to the Orchestrator. It answers and may start work that commits nothing (lib/command/chat.ts); approving stays with the owner's own click. */
export async function POST(req: Request) {
  const lim = limited(`command:${clientKey(req)}`, 12); if (!lim.ok) return NextResponse.json({ error: `Too many messages. Try again in ${Math.ceil(lim.retryInMs / 1000)} s.` }, { status: 429 });
  const { text } = (await req.json().catch(() => ({}))) as { text?: unknown };
  if (typeof text !== "string" || !text.trim()) return NextResponse.json({ error: "Type a message first." }, { status: 400 });
  if (text.length > CHAT_MAX) return NextResponse.json({ error: `Too long: at most ${CHAT_MAX} characters.` }, { status: 400 });
  const answer = await talk(text, commandNow); return NextResponse.json({ answer, state: await commandNow() }, { headers: { "cache-control": "no-store" } });
}
