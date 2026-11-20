import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { load, transact, audit } from "@/lib/store";

export const dynamic = "force-dynamic";
const view = () => { const b = load().settings.opsBot ?? {}; return { tokenSet: Boolean(process.env.TELEGRAM_OPS_BOT_TOKEN), paired: Boolean(b.chatId), pairCode: b.chatId ? undefined : b.pairCode, mutedUntil: b.mutedUntil ?? null }; };

export function GET() { return NextResponse.json(view()); }
/** pair: a one-time code to send to Bot Operasi as /pair <code>. unpair: forget the chat. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { action?: string };
  if (b.action === "pair") transact((s) => { s.settings.opsBot = { ...(s.settings.opsBot ?? {}), chatId: undefined, pairCode: String(crypto.randomInt(100000, 999999)) }; });
  else if (b.action === "unpair") transact((s) => { s.settings.opsBot = {}; audit(s, "owner", "opsbot.unpaired", "Bot Operasi chat removed"); });
  else return NextResponse.json({ error: "unknown action" }, { status: 400 });
  return NextResponse.json(view());
}
