import { NextResponse } from "next/server";
import { load, transact } from "@/lib/store";
import { followUpCandidates, runFollowUps } from "@/lib/agents/followup";
import { followUpTexts } from "@/lib/sales/autopilot";

export const dynamic = "force-dynamic";
export async function GET() { const s = load(); return NextResponse.json(followUpCandidates(s).map((c) => ({ buyer: c.buyer.name, kind: c.kind, why: c.why, quietDays: c.quietDays }))); }
/** Files follow-up drafts as proposals for the owner, in each buyer's language when a model is connected. Nothing is sent. */
export async function POST() { const texts = await followUpTexts(5); return NextResponse.json({ proposals: transact((s) => runFollowUps(s, 5, texts)).length }); }
