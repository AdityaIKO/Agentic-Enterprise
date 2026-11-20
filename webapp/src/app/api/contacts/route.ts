import { NextResponse } from "next/server";
import { load, transact, audit } from "@/lib/store";
import { makePasskey, checkPasskey, openPhone, passkeyLocked, passkeyFailed, passkeyReset, PASSKEY_MIN } from "@/lib/contacts";
import { allBuyers } from "@/lib/agents/customer";

export const dynamic = "force-dynamic";

/** Is a passkey set? (Never returns numbers.) */
export function GET() {
  const s = load();
  return NextResponse.json({ passkeySet: Boolean(s.settings.contactPasskey), locked: passkeyLocked(), withPhone: allBuyers(s).filter((b) => b.phone).length });
}

/** set: create or change the passkey (changing needs the current one). reveal: the full numbers, for the owner's screen only. Every reveal is audited (without the numbers). */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { action?: string; passkey?: string; current?: string; buyerId?: string };
  if (passkeyLocked()) return NextResponse.json({ error: "Too many wrong passkeys. Try again in 15 minutes." }, { status: 429 });
  const s = load(), k = s.settings.contactPasskey;
  if (b.action === "set") {
    if (typeof b.passkey !== "string" || b.passkey.length < PASSKEY_MIN) return NextResponse.json({ error: `Use at least ${PASSKEY_MIN} characters.` }, { status: 400 });
    if (k && !checkPasskey(b.current ?? "", k)) { passkeyFailed(); return NextResponse.json({ error: "The current passkey is wrong." }, { status: 403 }); }
    transact((st) => { st.settings.contactPasskey = makePasskey(b.passkey!); audit(st, "owner", k ? "contacts.passkey_changed" : "contacts.passkey_set", "passkey for buyer phone numbers"); });
    passkeyReset(); return NextResponse.json({ ok: true });
  }
  if (b.action === "reveal") {
    if (!k) return NextResponse.json({ error: "Set a passkey first." }, { status: 400 });
    if (!checkPasskey(b.passkey ?? "", k)) { passkeyFailed(); return NextResponse.json({ error: "Wrong passkey." }, { status: 403 }); }
    passkeyReset();
    const list = allBuyers(s).filter((x) => x.phone && (!b.buyerId || x.id === b.buyerId));
    const numbers: Record<string, string> = {}; for (const x of list) { const d = openPhone(x.phone!.enc); if (d) numbers[x.id] = `+${d}`; }
    transact((st) => audit(st, "owner", "contacts.revealed", `${Object.keys(numbers).length} buyer phone number(s) shown on screen`));
    return NextResponse.json({ numbers, seconds: 300 }, { headers: { "cache-control": "no-store" } });
  }
  return NextResponse.json({ error: "unknown action" }, { status: 400 });
}
