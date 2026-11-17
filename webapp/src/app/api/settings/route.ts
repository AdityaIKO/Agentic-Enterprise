import { NextResponse } from "next/server";
import { load, save, audit } from "@/lib/store";
import { routineConfig, ROUTINE_IDS, validTime } from "@/lib/routines";

export const dynamic = "force-dynamic";

export async function PATCH(req: Request) {
  const b = (await req.json()) as Record<string, number | string[] | Record<string, number>>;
  const s = load();
  const allowed = ["maxDiscountPct", "minMarkupPct", "bagKg", "largeOrderContainers40ft", "idrPerUsd"];
  for (const k of allowed) if (typeof b[k] === "number") (s.settings as any)[k] = b[k];
  if (Array.isArray(b.verifiedClaims)) s.settings.verifiedClaims = b.verifiedClaims as string[];
  const rt = (b as { routines?: Record<string, { on?: unknown; time?: unknown }> }).routines;
  if (rt && typeof rt === "object") {                                    // daily routine schedule: only known routines, a boolean and a HH:MM time
    const cur = routineConfig(s);
    for (const id of ROUTINE_IDS) { const v = rt[id]; if (!v) continue; cur[id] = { on: typeof v.on === "boolean" ? v.on : cur[id].on, time: validTime(v.time) ? v.time : cur[id].time }; }
    s.settings.routines = cur;
  }
  audit(s, "owner", "settings.updated", JSON.stringify(b));
  save(s);
  return NextResponse.json({ ok: true });
}
