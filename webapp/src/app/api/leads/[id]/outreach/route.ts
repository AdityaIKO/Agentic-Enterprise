import { NextResponse } from "next/server";
import { load } from "@/lib/store";
import { draftFor } from "@/lib/sales/run";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { step } = (await req.json().catch(() => ({}))) as { step?: 1 | 2 | 3 };
  const l = load().leads.find((x) => x.id === id);
  if (!l) return NextResponse.json({ error: "not found" }, { status: 404 });
  const st = (step ?? l.outreach.length + 1) as 1 | 2 | 3;
  if (st > 3) return NextResponse.json({ error: "Sequence finished (3 messages). Mark the lead as lost or skip." }, { status: 400 });
  if (!(await draftFor(l, st, undefined, true))) return NextResponse.json({ error: "A message for this company already waits for your approval." }, { status: 409 });
  return NextResponse.json({ ok: true });
}
