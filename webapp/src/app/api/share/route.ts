import fs from "node:fs";
import { checkShare } from "@/lib/content/share";

export const dynamic = "force-dynamic";
const TYPES: Record<string, string> = { mp4: "video/mp4", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png" };

/** Serves one finished render behind a signed, expiring link (see lib/content/share.ts). Used by Instagram and Facebook to fetch what KCMAS posts. */
export async function GET(req: Request) {
  const u = new URL(req.url), file = checkShare(u.searchParams.get("f"), u.searchParams.get("e"), u.searchParams.get("s"));
  if (!file) return new Response("Not found", { status: 404 });
  const ext = file.split(".").pop()!.toLowerCase(), size = fs.statSync(file).size;
  return new Response(fs.readFileSync(file), { headers: { "content-type": TYPES[ext] ?? "application/octet-stream", "content-length": String(size), "cache-control": "private, max-age=600" } });
}
