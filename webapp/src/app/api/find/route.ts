import { NextResponse } from "next/server";
import { load } from "@/lib/store";
import { find } from "@/lib/find";

export const dynamic = "force-dynamic";
export const GET = (req: Request) => NextResponse.json({ hits: find(load(), (new URL(req.url).searchParams.get("q") ?? "").slice(0, 80)) }, { headers: { "cache-control": "no-store" } });
