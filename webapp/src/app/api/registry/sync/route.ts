import { NextResponse } from "next/server";
import { transact } from "@/lib/store";
import { syncLeads } from "@/lib/agents/registry";

export const dynamic = "force-dynamic";

/** Brings the registry up to date now (it also runs on every event and every 10 minutes). */
export async function POST() {
  const r = transact((s) => syncLeads(s));
  return NextResponse.json({ ok: true, created: r.created.length, moved: r.moved.length, proposed: r.proposed.length, linked: r.linked });
}
