import { fileStamp, peek } from "@/lib/store";
import { diffSince, parseCursor } from "@/lib/office/feed";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Counts open streams in this server process, so a leak would show (see ?stats=1).
const g = globalThis as unknown as { __officeStreams?: number };

/** Live feed for the Office page (server-sent events). Read-only: about once a second it checks whether the store file changed and, if so, sends what was recorded
 *  since the client's cursor (amounts masked, no proposal titles). The cursor comes from Last-Event-ID on a reconnect, or from ?since= on the first connect. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  if (url.searchParams.has("stats")) return Response.json({ open: g.__officeStreams ?? 0 });
  let cursor = parseCursor(req.headers.get("last-event-id") ?? url.searchParams.get("since"));
  const enc = new TextEncoder(); let stamp = "", closed = false, timer: ReturnType<typeof setInterval> | undefined, beat: ReturnType<typeof setInterval> | undefined, stop = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(ctrl) {
      g.__officeStreams = (g.__officeStreams ?? 0) + 1;
      stop = () => { if (closed) return; closed = true; clearInterval(timer); clearInterval(beat); g.__officeStreams = Math.max(0, (g.__officeStreams ?? 1) - 1); req.signal.removeEventListener("abort", stop); try { ctrl.close(); } catch { /* already closed */ } };
      const send = (text: string) => { if (closed) return; try { ctrl.enqueue(enc.encode(text)); } catch { stop(); } };
      const tick = () => {
        try {
          const st = fileStamp(); if (st === stamp) return; stamp = st;
          const d = diffSince(peek(), cursor); cursor = parseCursor(d.cursor);
          if (!d.empty) send(`id: ${d.cursor}\nevent: delta\ndata: ${JSON.stringify(d)}\n\n`);
        } catch { /* a half-written or missing file: try again on the next tick */ stamp = ""; }
      };
      send("retry: 2000\n: connected\n\n"); tick();
      timer = setInterval(tick, 1000); beat = setInterval(() => send(": heartbeat\n\n"), 15000);
      req.signal.addEventListener("abort", stop);
    },
    cancel() { stop(); },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" } });
}
