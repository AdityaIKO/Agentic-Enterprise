import { NextResponse } from "next/server";
import { commandNow } from "@/lib/command/now";
import { clearChat, setPaused } from "@/lib/command/chat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const now = async () => NextResponse.json(await commandNow(), { headers: { "cache-control": "no-store" } });

/** The first page asks for this every few seconds. Read-only. */
export const GET = now;
/** pause and go_on: the owner's switch for everything that starts by itself. clear: empties the talk with the Orchestrator; the audit log keeps what was done. */
export async function POST(req: Request) {
  const { action } = (await req.json().catch(() => ({}))) as { action?: string };
  if (action === "pause" || action === "go_on") setPaused(action === "pause"); else if (action === "clear") clearChat(); else return NextResponse.json({ error: "unknown action" }, { status: 400 });
  return now();
}
