// KCMAS starts by itself when you log in to the Mac, runs without a Terminal window and starts again after a crash.
//   npm run autostart             turn it on (also after you changed webapp/.env: npm run autostart -- restart is enough)
//   npm run autostart -- status   is it running, and does the web address work
//   npm run autostart -- restart  after a change in webapp/.env
//   npm run autostart -- off      turn it off
//   npm run update                fetch the newest version, build it and switch over; the old one keeps running until the new one is ready
// It uses macOS's own way (a launch agent in ~/Library/LaunchAgents). No password or key is written into that file; KCMAS reads webapp/.env as before.
import { spawnSync } from "node:child_process";
import net from "node:net";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline/promises";
import { fileURLToPath } from "node:url";

export const LABEL = "com.krakacoal.kcmas", OPENER = `${LABEL}.open`;
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), HOME = os.homedir(), AGENTS = path.join(HOME, "Library", "LaunchAgents"), LOG = process.env.KCMAS_LOG || path.join(HOME, "Library", "Logs", "KCMAS.log"), LIVE = path.join(APP, "data", "live.json");
const MAC = process.platform === "darwin" || process.env.KCMAS_TEST_MAC === "1", PORT = process.env.KCMAS_PORT || "3000", LOCAL = `http://localhost:${PORT}`, LAUNCHCTL = process.env.KCMAS_LAUNCHCTL || "/bin/launchctl", ME = `gui/${process.getuid?.() ?? 501}`;
class Stop extends Error {}
const say = (kind, t) => console.log(`${kind.padEnd(6)} ${t}`), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const run = (cmd, args, o = {}) => { const r = spawnSync(cmd, args, { cwd: APP, encoding: "utf8", maxBuffer: 64e6, ...o }); return { ok: r.status === 0, code: r.status, out: `${r.stdout ?? ""}${r.stderr ?? ""}`.trim() }; };
const plistOf = (label) => path.join(AGENTS, `${label}.plist`), envValue = (k) => { try { return fs.readFileSync(path.join(APP, ".env"), "utf8").match(new RegExp(`^${k}=(.*)$`, "m"))?.[1].trim().replace(/^(["'])(.*)\1$/, "$2") ?? ""; } catch { return ""; } };
export const site = () => (envValue("PUBLIC_BASE_URL") || "https://ops.krakacoal.com").replace(/\/+$/, "");

/** A path to node that survives an update: Homebrew's own link instead of the folder of one version. */
export function stableNode(exec = process.execPath, links = ["/opt/homebrew/bin/node", "/usr/local/bin/node"]) { for (const l of links) { try { if (fs.realpathSync(l) === fs.realpathSync(exec)) return l; } catch { /* not there */ } } return exec; }
const xml = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** The description macOS reads. keep: start again whenever it ends (the server); otherwise once per login (opening the page). */
export function plist({ label, args, keep, env = {}, log, cwd }) {
  const dict = (o) => Object.entries(o).map(([k, v]) => `    <key>${xml(k)}</key><string>${xml(v)}</string>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict>\n  <key>Label</key><string>${xml(label)}</string>\n  <key>ProgramArguments</key><array>\n${args.map((a) => `    <string>${xml(a)}</string>`).join("\n")}\n  </array>\n  <key>WorkingDirectory</key><string>${xml(cwd)}</string>\n  <key>EnvironmentVariables</key><dict>\n${dict(env)}\n  </dict>\n  <key>RunAtLoad</key><true/>\n${keep ? "  <key>KeepAlive</key><true/>\n  <key>ThrottleInterval</key><integer>15</integer>\n" : ""}  <key>StandardOutPath</key><string>${xml(log)}</string>\n  <key>StandardErrorPath</key><string>${xml(log)}</string>\n</dict></plist>\n`;
}
/** macOS does not let background programs read these folders without asking, and nobody would see the question. */
export const guarded = (dir, home = HOME) => ["Desktop", "Documents", "Downloads", "Library/Mobile Documents"].find((f) => dir === path.join(home, f) || dir.startsWith(path.join(home, f) + path.sep)) ?? null;

const loaded = (label) => run(LAUNCHCTL, ["print", `${ME}/${label}`]).ok;
async function unload(label) { if (!loaded(label)) return; run(LAUNCHCTL, ["bootout", `${ME}/${label}`]); for (let i = 0; i < 40 && loaded(label); i++) await sleep(250); }
async function loadAgent(label, o) {
  fs.mkdirSync(AGENTS, { recursive: true }); fs.mkdirSync(path.dirname(LOG), { recursive: true }); await unload(label);
  const env = { PATH: [...new Set([path.dirname(stableNode()), path.join(HOME, ".local/bin"), "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"])].join(":"), LANG: "en_US.UTF-8", ...(process.env.KCMAS_TEST_MAC === "1" ? { KCMAS_PORT: PORT, KCMAS_LOG: LOG } : {}) };
  fs.writeFileSync(plistOf(label), plist({ label, env, log: LOG, cwd: APP, ...o }), { mode: 0o644 });
  for (let i = 0; i < 3; i++) { const r = run(LAUNCHCTL, ["bootstrap", ME, plistOf(label)]); if (r.ok || loaded(label)) return; await sleep(1500); if (i === 2) throw new Stop(`macOS did not accept the automatic start: ${r.out.slice(0, 200)}`); }
}
net.setDefaultAutoSelectFamilyAttemptTimeout?.(5000);   // a slow network is not a dead one
/** Can this network reach a port? Used only when the web address does not work, to tell the Wi-Fi from the tunnel program. */
export const port = (host, p, ms = 6000) => new Promise((ok) => { const s = net.connect({ host, port: p, timeout: ms }), end = (v) => { s.destroy(); ok(v); }; s.once("connect", () => end(true)); s.once("error", () => end(false)); s.once("timeout", () => end(false)); });
const health = async (base = LOCAL, ms = 5000) => { try { const r = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(ms), cache: "no-store" }); const j = await r.json(); return typeof j.pendingProposals === "number" ? j : null; } catch { return null; } };
async function answers(seconds) { for (let i = 0; i < seconds * 2; i++) { if (await health()) return true; await sleep(500); } return false; }
const logTail = () => { try { return fs.readFileSync(LOG, "utf8").trim().split("\n").slice(-8).map((l) => `       ${l.slice(0, 160)}`).join("\n"); } catch { return ""; } };

const readLive = () => { try { return JSON.parse(fs.readFileSync(LIVE, "utf8")); } catch { return null; } }, commit = () => { const r = run("git", ["rev-parse", "--short", "HEAD"]); return r.ok ? r.out : ""; };
/** Builds next to the running version, in the other of two folders, so a build that fails changes nothing. */
function build() {
  const dist = readLive()?.dist === ".next-live-a" ? ".next-live-b" : ".next-live-a"; fs.rmSync(path.join(APP, dist), { recursive: true, force: true });
  fs.writeFileSync(path.join(APP, "tsconfig.live.json"), JSON.stringify({ extends: "./tsconfig.json", include: ["next-env.d.ts", "src/**/*.ts", "src/**/*.tsx", `${dist}/types/**/*.ts`] }));   // Next writes into this file; the shared one stays as it is
  say("...", "building KCMAS. This takes one to three minutes.");
  const r = run(process.execPath, ["node_modules/next/dist/bin/next", "build"], { env: { ...process.env, NODE_ENV: "production", KCMAS_LIVE: "1", NEXT_DIST_DIR: dist, NEXT_TELEMETRY_DISABLED: "1" } });
  if (!r.ok) throw new Stop(`The build failed, so nothing was changed. The last lines:\n${r.out.split("\n").slice(-12).join("\n")}`); fs.rmSync(path.join(APP, dist, "cache"), { recursive: true, force: true }); return { dist, commit: commit(), at: new Date().toISOString() };
}
const writeLive = (l) => { fs.mkdirSync(path.dirname(LIVE), { recursive: true }); fs.writeFileSync(LIVE, JSON.stringify(l)); };
async function switchTo(next) {
  const old = readLive(); writeLive(next); run(LAUNCHCTL, ["kickstart", "-k", `${ME}/${LABEL}`]); await sleep(1500);
  if (await answers(60)) return; const why = logTail(); if (old) { writeLive(old); run(LAUNCHCTL, ["kickstart", "-k", `${ME}/${LABEL}`]); await answers(60); }
  throw new Stop(`The new version did not start${old ? ", so the old one runs again" : ""}. The last lines of the log:\n${why}`);
}
/** The web address does not work: is it the tunnel program, the Wi-Fi, or the internet? */
async function noTunnel(url) {
  const runs = run("pgrep", ["-x", "cloudflared"]).ok, [edge, web, meta] = await Promise.all([port("region1.v2.argotunnel.com", 7844), port("github.com", 443), port("graph.facebook.com", 443)]);
  if (!web) return say("FIX", "this Mac has no internet connection now. Check the Wi-Fi.");
  if (!edge) say("FIX", `${url} does not work, most likely because this network blocks the Cloudflare tunnel (port 7844). Connect the Mac to your phone's hotspot or another Wi-Fi. On this Mac itself KCMAS works at ${LOCAL}.`);
  else say("FIX", runs ? `${url} does not reach KCMAS yet. The Cloudflare tunnel is running and the network is fine. Wait a minute; if it stays like this: sudo launchctl kickstart -k system/com.cloudflare.cloudflared` : `${url} does not work because the Cloudflare tunnel is not running on this Mac. Start it: sudo launchctl kickstart -k system/com.cloudflare.cloudflared`);
  if (!meta) say("FIX", "this network does not let the Mac reach Facebook either, so KCMAS cannot post there from this Wi-Fi.");
}
/** Is the web address connected to this computer, and will it still be after a restart? */
async function tunnel() {
  const url = site(); for (let i = 0; i < 4; i++) { if (await health(url, 8000)) { say("ok", `${url} works`); break; } if (i === 3) await noTunnel(url); else await sleep(2500); }
  const service = ["/Library/LaunchDaemons/com.cloudflare.cloudflared.plist", path.join(AGENTS, "com.cloudflare.cloudflared.plist")].some((f) => fs.existsSync(f));
  if (service) say("ok", "the Cloudflare tunnel starts by itself too"); else if (run("pgrep", ["-x", "cloudflared"]).ok) say("note", "the Cloudflare tunnel runs now, but I found no automatic start for it. After the next restart of the Mac, check that the web address still works.");
}

async function on(flags) {
  const g = guarded(APP); if (g) throw new Stop(`KCMAS is in your ${g} folder. macOS does not let programs that start by themselves read it. Move the folder, for example to ${path.join(HOME, "Projects")}, and run this again from there.`);
  if (!fs.existsSync(path.join(APP, "node_modules/next"))) throw new Stop("Run npm install first, then this again."); if (!fs.existsSync(path.join(APP, ".env"))) throw new Stop("webapp/.env is missing. Run npm run login:setup first.");
  if (!loaded(LABEL) && await health()) throw new Stop("KCMAS already runs in a Terminal window. Go to that window, press Control + C, and run this again.");
  let open = flags.includes("--open") || (!flags.includes("--no-open") && fs.existsSync(plistOf(OPENER)));
  if (!flags.includes("--open") && !flags.includes("--no-open") && !fs.existsSync(plistOf(LABEL)) && process.stdin.isTTY) { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); const a = await rl.question(`Also open ${site()} in your browser each time you log in? (Enter = yes, n = no) `); rl.close(); open = !/^n/i.test(a.trim()); }
  const next = build(), first = !loaded(LABEL); if (first) { writeLive(next); await loadAgent(LABEL, { keep: true, args: [stableNode(), path.join(APP, "scripts", "live.mjs")] }); if (!(await answers(60))) { const why = logTail(); await unload(LABEL); fs.rmSync(plistOf(LABEL), { force: true }); throw new Stop(`KCMAS did not start, so the automatic start is off again. The last lines of the log:\n${why}`); } } else await switchTo(next);
  say("ok", "KCMAS runs now, and starts by itself each time you log in to this Mac"); await tunnel();
  if (open) { await loadAgent(OPENER, { keep: false, args: [stableNode(), path.join(APP, "scripts", "autostart.mjs"), "open-page"] }); say("ok", "the page opens by itself when you log in"); } else { await unload(OPENER); fs.rmSync(plistOf(OPENER), { force: true }); }
  console.log(`\nYou can close this window. macOS may say that a background item was added: that is KCMAS.\nNew version later: npm run update. Turn it off: npm run autostart -- off. If something is wrong, the log is ${LOG}`);
}
async function off() { await unload(OPENER); await unload(LABEL); for (const l of [LABEL, OPENER]) fs.rmSync(plistOf(l), { force: true }); say("ok", "KCMAS is stopped and no longer starts by itself. Your data is untouched. Start it by hand with npm run dev, or turn this on again with npm run autostart."); }
async function restart(flags = []) { if (!loaded(LABEL)) { if (flags.includes("--if-on")) return say("note", "KCMAS does not start by itself on this Mac. If it runs in a Terminal window, stop it there with Control + C and start it again."); throw new Stop("The automatic start is off. Turn it on with npm run autostart."); } run(LAUNCHCTL, ["kickstart", "-k", `${ME}/${LABEL}`]); await sleep(1500); if (!(await answers(60))) throw new Stop(`KCMAS did not start. The last lines of the log:\n${logTail()}`); say("ok", "KCMAS started again"); }
async function status() {
  const l = readLive(), is = loaded(LABEL); say(is ? "ok" : "note", is ? "KCMAS starts by itself" : "the automatic start is off. Turn it on with npm run autostart"); if (is) { if (await health()) say("ok", `it runs, version ${l?.commit || "?"} built ${l?.at?.slice(0, 16).replace("T", " ")} UTC`); else say("FIX", `it does not answer. The last lines of the log:\n${logTail()}`); await tunnel(); }
}
async function update(flags) {
  const before = commit(), lock = () => { try { return fs.readFileSync(path.join(APP, "package-lock.json"), "utf8"); } catch { return ""; } }, l0 = lock(); say("...", "fetching the newest version"); const p = run("git", ["pull", "--ff-only"]);
  if (!p.ok) throw new Stop(`Git could not fetch it, and nothing was changed:\n${p.out.split("\n").slice(-6).join("\n")}`); const after = commit(), same = before === after && readLive()?.commit === after;
  if (lock() !== l0 || !fs.existsSync(path.join(APP, "node_modules/next"))) { say("...", "installing packages"); const i = run("npm", ["install", "--no-audit", "--no-fund", "--fetch-retries=8"], { shell: process.platform === "win32" }); if (!i.ok) throw new Stop(`npm install failed:\n${i.out.split("\n").slice(-6).join("\n")}\nThe running version was not touched. Run npm run update again.`); }
  if (!MAC || !loaded(LABEL)) { say("ok", `version ${after} is here. KCMAS does not start by itself on this computer: npm run autostart turns that on`); return; }
  if (same && !flags.includes("--again")) { say("ok", `you already have the newest version (${after}), and it runs`); return; }
  await switchTo(build()); say("ok", `version ${after} runs now`);
}
async function openPage() { if (!(await answers(150))) return; for (let i = 0; i < 20; i++) { if (await health(site(), 6000)) return void run("/usr/bin/open", [site()]); await sleep(3000); } run("/usr/bin/open", [LOCAL]); }

async function main() {
  const [what = "on", ...flags] = process.argv.slice(2).flatMap((a) => (a.startsWith("--") ? [a] : [a])), cmd = what.startsWith("--") ? "on" : what, all = what.startsWith("--") ? [what, ...flags] : flags;
  if (cmd === "update") return update(all); if (!MAC) throw new Stop("The automatic start is made for a Mac. On a server use Docker (see README) or a systemd service.");
  const go = { on, off, restart, status, "open-page": openPage }[cmd]; if (!go) throw new Stop(`I do not know "${cmd}". Possible: status, restart, off.`); await go(all);
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { say("FIX", e instanceof Stop ? e.message : e.stack); process.exitCode = 1; });
