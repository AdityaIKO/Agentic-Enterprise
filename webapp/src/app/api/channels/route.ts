import { NextResponse } from "next/server";
import { transact, audit } from "@/lib/store";

export const dynamic = "force-dynamic";
/** What a channel cost and how many serious inquiries it brought, entered by the owner. */
export async function PATCH(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { id?: string; spendUsd?: number; qualifiedRfqs?: number }, ok = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x >= 0 && x < 1e7;
  if (!ok(b.spendUsd) || !ok(b.qualifiedRfqs)) return NextResponse.json({ error: "Enter numbers of 0 or more. Nothing was saved." }, { status: 400 });
  const done = transact((s) => { const c = s.channels.find((x) => x.id === b.id); if (!c) return false; c.spendUsd = b.spendUsd!; c.qualifiedRfqs = Math.round(b.qualifiedRfqs!); audit(s, "owner", "channel.updated", `${c.name}: USD ${c.spendUsd}, ${c.qualifiedRfqs} inquiries`); return true; });
  return done ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "This channel does not exist" }, { status: 404 });
}
