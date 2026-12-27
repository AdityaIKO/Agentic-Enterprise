// The process that macOS keeps running (see autostart.mjs): the built version of KCMAS on port 3000. Not meant to be started by hand.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."); process.chdir(APP);
const live = JSON.parse(fs.readFileSync(path.join(APP, "data", "live.json"), "utf8"));
const LOG = process.env.KCMAS_LOG || path.join(os.homedir(), "Library", "Logs", "KCMAS.log");
try { if (fs.statSync(LOG).size > 5e6) { fs.copyFileSync(LOG, `${LOG}.old`); fs.truncateSync(LOG); } } catch { /* no log yet */ }
Object.assign(process.env, { NODE_ENV: "production", KCMAS_LIVE: "1", NEXT_DIST_DIR: live.dist, NEXT_TELEMETRY_DISABLED: "1" });
// On the charger the Mac stays awake while KCMAS runs, so posts go out on time; on battery it sleeps as usual. A closed lid still sleeps.
if (process.platform === "darwin" && process.env.KCMAS_AWAKE !== "off") spawn("/usr/bin/caffeinate", ["-s", "-w", String(process.pid)], { stdio: "ignore", detached: true }).on("error", () => undefined).unref();
console.log(`\n${new Date().toString().slice(0, 24)}  KCMAS starts (version ${live.commit ?? "?"}, ${live.dist})`);
process.argv = [process.argv[0], path.join(APP, "node_modules/next/dist/bin/next"), "start", "-p", process.env.KCMAS_PORT || "3000"];
await import(pathToFileURL(process.argv[1]).href);
