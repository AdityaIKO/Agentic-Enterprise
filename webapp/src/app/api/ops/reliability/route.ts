import { NextResponse } from "next/server";
import { load } from "@/lib/store";
import { checkReliability } from "@/lib/ops/runtime";
import { summary } from "@/lib/agents/reliability";

export const dynamic = "force-dynamic";
/** Division 7: GET shows the last check; POST runs it now. Neither changes business data. */
export function GET() { const r = load().reliability; return NextResponse.json({ lastRun: r?.lastRun ?? null, summary: summary(r?.findings ?? []), findings: r?.findings ?? [] }); }
export async function POST() { await checkReliability({ force: true }); return GET(); }
