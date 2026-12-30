import { NextResponse } from "next/server";
import { studioNow } from "@/lib/content/studio-now";

export const dynamic = "force-dynamic";
/** The content team right now, for the studio office. Reads only. */
export const GET = () => NextResponse.json(studioNow(), { headers: { "cache-control": "no-store" } });
