import { NextResponse } from "next/server";
import { load, save } from "@/lib/store";
import { followUpCandidates, runFollowUps } from "@/lib/agents/followup";

export const dynamic = "force-dynamic";
export async function GET() { const s = load(); return NextResponse.json(followUpCandidates(s).map((c) => ({ buyer: c.buyer.name, kind: c.kind, why: c.why, quietDays: c.quietDays }))); }
/** Files follow-up drafts as proposals for the owner. Nothing is sent. */
export async function POST() { const s = load(); const made = runFollowUps(s); save(s); return NextResponse.json({ proposals: made.length }); }
