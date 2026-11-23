import { NextResponse } from "next/server";
import { transact } from "@/lib/store";
import { getLead, setStage, setNote, STAGES, SIDE, STAGE_NAME, type Stage } from "@/lib/agents/registry";

export const dynamic = "force-dynamic";

/** The owner sets a lead's stage by hand (kept as a correction with his reason) or writes his own status note. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = (await req.json()) as { stage?: string; note?: string; why?: string };
  if (b.stage && ![...STAGES, ...SIDE].includes(b.stage as Stage)) return NextResponse.json({ error: "unknown stage" }, { status: 400 });
  try {
    const r = transact((s) => {
      const r = getLead(s, id); if (!r) throw new Error("lead not found");
      if (typeof b.note === "string") setNote(s, r, b.note);
      if (b.stage && b.stage !== r.stage) setStage(s, r, b.stage as Stage, `set by you${b.why?.trim() ? `: ${b.why.trim().slice(0, 200)}` : ` (was ${STAGE_NAME[r.stage]})`}`, "owner");
      return r;
    });
    return NextResponse.json({ ok: true, lead: r });
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 400 }); }
}
