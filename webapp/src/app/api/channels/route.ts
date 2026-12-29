import { NextResponse } from "next/server";
import { transact, audit, uid } from "@/lib/store";

export const dynamic = "force-dynamic";
const ok = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x >= 0 && x < 1e12;
type Body = { id?: string; name?: string; spendUsd?: number; spendIdr?: number; qualifiedRfqs?: number };
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** What a channel cost and how many serious inquiries it brought, entered by the owner, in rupiah (or in dollars, as before). */
export async function PATCH(req: Request) {
  const b = (await req.json().catch(() => ({}))) as Body;
  if (!(ok(b.spendIdr) || (ok(b.spendUsd) && b.spendUsd < 1e7)) || !ok(b.qualifiedRfqs) || b.qualifiedRfqs >= 1e7) return bad("Enter numbers of 0 or more. Nothing was saved.");
  const done = transact((s) => { const c = s.channels.find((x) => x.id === b.id); if (!c) return false; if (ok(b.spendIdr)) { c.spendIdr = Math.round(b.spendIdr); c.spendUsd = +(b.spendIdr / (s.settings.idrPerUsd || 1)).toFixed(2); } else { c.spendUsd = b.spendUsd!; c.spendIdr = undefined; } c.qualifiedRfqs = Math.round(b.qualifiedRfqs!); audit(s, "owner", "channel.updated", `${c.name}: ${c.spendIdr !== undefined ? `Rp ${c.spendIdr}` : `USD ${c.spendUsd}`}, ${c.qualifiedRfqs} inquiries`); return true; });
  return done ? NextResponse.json({ ok: true }) : bad("This channel does not exist", 404);
}
/** Another place where the owner spends money on finding buyers: a marketplace, a fair, a directory. */
export async function POST(req: Request) {
  const name = String(((await req.json().catch(() => ({}))) as Body).name ?? "").trim().slice(0, 60); if (name.length < 2) return bad("Give it a name.");
  const id = transact((s) => { if (s.channels.some((c) => c.name.toLowerCase() === name.toLowerCase())) return null; const c = { id: uid("CH"), name, spendUsd: 0, spendIdr: 0, qualifiedRfqs: 0 }; s.channels.push(c); audit(s, "owner", "channel.added", name); return c.id; });
  return id ? NextResponse.json({ ok: true, id }) : bad("This one is in the list already.", 409);
}
export async function DELETE(req: Request) {
  const id = ((await req.json().catch(() => ({}))) as Body).id;
  const done = transact((s) => { const c = s.channels.find((x) => x.id === id); if (!c) return false; s.channels = s.channels.filter((x) => x !== c); audit(s, "owner", "channel.removed", `${c.name}: Rp ${c.spendIdr ?? Math.round(c.spendUsd * s.settings.idrPerUsd)}, ${c.qualifiedRfqs} inquiries`); return true; });
  return done ? NextResponse.json({ ok: true }) : bad("This channel does not exist", 404);
}
