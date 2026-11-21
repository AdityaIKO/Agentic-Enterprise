import { NextResponse } from "next/server";
import { load, transact, audit } from "@/lib/store";
import { DEFAULT_OPENERS, makeOpener, type OpenerSource } from "@/lib/leads/openers";
import type { Category } from "@/lib/types";

export const dynamic = "force-dynamic";
const PRODUCTS = ["coconut", "bbq-coconut", "hardwood", "sawdust"];
const view = () => ({ own: load().settings.openers ?? [], defaults: DEFAULT_OPENERS });

export function GET() { return NextResponse.json(view()); }
/** Add the owner's own opener (a new ad campaign or form), or remove one. Defaults cannot be removed. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { action?: string; id?: string; phrase?: string; label?: string; product?: string; source?: string };
  if (b.action === "remove") { transact((s) => { s.settings.openers = (s.settings.openers ?? []).filter((o) => o.id !== b.id); audit(s, "owner", "opener.removed", b.id ?? ""); }); return NextResponse.json(view()); }
  const product = b.product === "bbq" ? "bbq" : PRODUCTS.includes(b.product ?? "") ? (b.product as Category) : null;
  const source: OpenerSource = b.source === "web-form" ? "web-form" : b.source === "other" ? "other" : "meta-ad";
  const o = makeOpener(b.phrase ?? "", b.label ?? "", product, source);
  if (typeof o === "string") return NextResponse.json({ error: o }, { status: 400 });
  transact((s) => { s.settings.openers = [...(s.settings.openers ?? []), o].slice(-50); audit(s, "owner", "opener.added", `${o.label}: ${o.product ?? (o.bbq ? "BBQ, product unknown" : "product unknown")}`); });
  return NextResponse.json(view());
}
