import { NextResponse } from "next/server";
import { transact } from "@/lib/store";
import { clarifyInquiry } from "@/lib/agents/intake";
import type { Category } from "@/lib/types";

export const dynamic = "force-dynamic";
const CATS: Category[] = ["coconut", "bbq-coconut", "sawdust", "hardwood"];

/** The owner fills in product, quantity or container for an inquiry labelled "Needs clarification". */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = (await req.json().catch(() => ({}))) as { category?: string; qtyT?: number | string; container?: string };
  const category = CATS.includes(b.category as Category) ? (b.category as Category) : undefined;
  const q = b.qtyT === undefined || b.qtyT === "" ? undefined : Number(b.qtyT);
  if (q !== undefined && !(q > 0 && q <= 5000)) return NextResponse.json({ error: "Quantity must be between 0 and 5,000 t." }, { status: 400 });
  const container = b.container === "20ft" || b.container === "40ft" ? b.container : undefined;
  const inq = transact((s) => clarifyInquiry(s, id, { category, qtyT: q, container }));
  if (!inq) return NextResponse.json({ error: "Inquiry not found." }, { status: 404 });
  return NextResponse.json({ needed: !!inq.clarify?.needed, missing: inq.clarify?.missing ?? [] });
}
