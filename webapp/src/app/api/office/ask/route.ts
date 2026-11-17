import { NextResponse } from "next/server";
import { load, save } from "@/lib/store";
import { ask } from "@/lib/office/ask";
import { limited, clientKey } from "@/lib/office/limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** A request to one agent from the Office details card. Same guards as everywhere else; the answer is text plus, when something commits, proposals that wait on Today.
 *  The app has no user login, so this is rate-limited and meant for a local or trusted deployment. */
export async function POST(req: Request) {
  const lim = limited(`ask:${clientKey(req)}`, 10); if (!lim.ok) return NextResponse.json({ status: "invalid", text: `Too many requests. Try again in ${Math.ceil(lim.retryInMs / 1000)} s.`, proposals: [], needsApproval: false }, { status: 429 });
  const { agent, text } = (await req.json().catch(() => ({}))) as { agent?: string; text?: string };
  const s = load(), r = await ask(s, String(agent ?? ""), typeof text === "string" ? text : "");
  save(s);
  return NextResponse.json(r, { status: r.status === "invalid" ? 400 : 200 });
}
