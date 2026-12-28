/** Questions in the Terminal for the setup commands: a plain one, and one for secrets that never shows what was pasted. */
import http from "node:http";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import readline from "node:readline";

export class Stop extends Error {}

let pipe: AsyncIterator<string> | undefined;
async function line(): Promise<string> { pipe ??= readline.createInterface({ input: process.stdin })[Symbol.asyncIterator](); const n = await pipe.next(); if (n.done) throw new Stop("There was no more input."); return n.value; }
export async function ask(q: string): Promise<string> {
  if (!process.stdin.isTTY) { process.stdout.write(q); const a = await line(); process.stdout.write("\n"); return a.trim(); }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((ok, no) => { rl.once("SIGINT", () => { rl.close(); no(new Stop("Stopped.")); }); rl.question(q, (a) => { rl.close(); ok(a.trim()); }); });
}
/** Reads a secret without showing it. Key by key, because the terminal's own line input cuts long pastes. */
export async function secret(q: string): Promise<string> {
  process.stdout.write(q); const say = (v: string) => process.stdout.write(v ? `  (hidden, ${v.length} characters)\n` : "\n");
  if (!process.stdin.isTTY) { const a = (await line()).trim(); say(a); return a; }
  return new Promise((ok, no) => {
    let v = ""; const i = process.stdin; i.setRawMode(true); i.resume(); i.setEncoding("utf8");
    const end = () => { i.off("data", on); i.setRawMode(false); i.pause(); };
    const on = (d: string) => { for (const ch of d.replace(/\x1b\[20[01]~/g, "")) {
      if (ch === "\u0003") { end(); process.stdout.write("\n"); return no(new Stop("Stopped.")); }
      if (ch === "\r" || ch === "\n") { if (!v && d.length > 1) continue; end(); say(v.trim()); return ok(v.trim()); }
      if (ch === "\u007f") v = v.slice(0, -1); else if (ch >= " ") v += ch; } };
    i.on("data", on);
  });
}

/** Opens the sign-in page of a service in the browser and waits for its answer on this computer. Returns the one-time code. */
export async function signIn(o: { port: number; host: string; url: (redirect: string, state: string) => string }): Promise<{ code: string; redirect: string }> {
  const state = crypto.randomBytes(16).toString("hex"), redirect = `http://${o.host}:${o.port}/callback`;
  return new Promise((ok, no) => {
    const page = (t: string) => `<!doctype html><meta charset="utf-8"><title>KCMAS</title><body style="font:18px system-ui;margin:15vh auto;max-width:30em;text-align:center">${t}</body>`;
    const srv = http.createServer((req, res) => {
      const u = new URL(req.url ?? "/", redirect); if (u.pathname !== "/callback") { res.writeHead(404).end(); return; }
      const code = u.searchParams.get("code"), good = !!code && u.searchParams.get("state") === state; res.writeHead(200, { "content-type": "text/html; charset=utf-8", connection: "close" }).end(page(good ? "Connected. You can close this page and go back to the Terminal." : "That did not work. Go back to the Terminal."));
      done(); if (good) ok({ code: code!, redirect }); else no(new Stop(u.searchParams.get("error_description") ?? (u.searchParams.get("error") === "access_denied" ? "You did not allow it in the browser." : "The answer of the browser did not fit. Run the command again.")));
    });
    const t = setTimeout(() => { done(); no(new Stop("Nobody signed in within 10 minutes. Run the command again.")); }, 10 * 60000), done = () => { clearTimeout(t); srv.close(); };
    srv.on("error", (e) => { clearTimeout(t); no(new Stop(`This computer cannot wait for the answer (${(e as Error).message}). Close other setup windows and run it again.`)); });
    srv.listen(o.port, "127.0.0.1", () => { const to = o.url(redirect, state); console.log(`\nYour browser opens. Sign in and allow it. If nothing opens, copy this address into the browser:\n\n${to}\n`); if (process.platform === "darwin" && !process.env.KCMAS_NO_BROWSER) spawn("open", [to], { stdio: "ignore", detached: true }).unref(); });
  });
}
