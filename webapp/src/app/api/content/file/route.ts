import fs from "node:fs";
import { Readable } from "node:stream";
import { mediaPath } from "@/lib/content/media";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm", mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", wav: "audio/wav", zip: "application/zip", txt: "text/plain; charset=utf-8" };

/** Serves a media file (asset, thumbnail, render or package) with range support, so videos can be scrubbed. Only files under the media folder. */
export async function GET(req: Request) {
  const url = new URL(req.url); let abs: string;
  try { abs = mediaPath(url.searchParams.get("p") ?? ""); } catch { return new Response("bad path", { status: 400 }); }
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return new Response("not found", { status: 404 });
  const size = fs.statSync(abs).size, type = TYPES[abs.split(".").pop()!.toLowerCase()] ?? "application/octet-stream";
  const head: Record<string, string> = { "Content-Type": type, "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=60" };
  if (url.searchParams.get("download")) head["Content-Disposition"] = `attachment; filename="${(url.searchParams.get("download") ?? "file").replace(/[^\w.\- ]/g, "_")}"`;
  const range = req.headers.get("range")?.match(/bytes=(\d*)-(\d*)/);
  if (!size) return new Response(null, { headers: { ...head, "Content-Length": "0" } });
  const stream = (start: number, end: number) => Readable.toWeb(fs.createReadStream(abs, { start, end })) as unknown as ReadableStream;   // read only as fast as it is watched, and closed when the viewer jumps or leaves
  if (range) {
    const start = range[1] ? +range[1] : Math.max(0, size - +range[2]), end = range[1] && range[2] ? Math.min(+range[2], size - 1) : size - 1;
    if (start >= size || start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    return new Response(stream(start, end), { status: 206, headers: { ...head, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) } });
  }
  return new Response(stream(0, size - 1), { headers: { ...head, "Content-Length": String(size) } });
}
