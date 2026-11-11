import { NextResponse } from "next/server";
import path from "node:path";
import { load } from "@/lib/store";
import { allBuyers, csv, dossier, summarise, writeFiles } from "@/lib/agents/customer";

export const dynamic = "force-dynamic";

/** GET ?format=csv|md downloads one file. POST writes buyers.csv and one Markdown dossier per buyer next to the data file (data/customers/). */
export async function GET(req: Request) {
  const s = load(); const f = new URL(req.url).searchParams.get("format") ?? "csv";
  if (f === "md") { const parts: string[] = []; for (const b of allBuyers(s)) parts.push(dossier(b, await summarise(b))); return new Response(parts.join("\n\n---\n\n"), { headers: { "content-type": "text/markdown; charset=utf-8", "content-disposition": "attachment; filename=buyers.md" } }); }
  return new Response(csv(s), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": "attachment; filename=buyers.csv" } });
}
export async function POST() {
  const s = load(); const base = process.env.DATA_FILE ? path.dirname(process.env.DATA_FILE) : path.join(process.cwd(), "data");
  return NextResponse.json(await writeFiles(s, path.join(base, "customers")));
}
