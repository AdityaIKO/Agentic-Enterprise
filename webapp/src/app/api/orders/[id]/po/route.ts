import { NextResponse } from "next/server";
import { transact } from "@/lib/store";
import { proposePo } from "@/lib/sales/steps";

export const dynamic = "force-dynamic";

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try { const p = transact((s) => { const o = s.orders.find((x) => x.id === id); if (!o) throw new Error("order not found"); return proposePo(s, o); }); return NextResponse.json({ proposalId: p.id }); }
  catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 400 }); }
}
