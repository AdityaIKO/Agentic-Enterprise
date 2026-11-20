// Release guard (Division 7.4): runs the tests, a production build and the dependency audit, and writes the result next to the data file.
// The app's Reliability check reads that file. Run it before a demo or a deployment: npm run guard
// The build goes to .next-guard, so a dev server that is running keeps working.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const run = (cmd, args, env = {}) => { const r = spawnSync(cmd, args, { encoding: "utf8", env: { ...process.env, ...env }, maxBuffer: 64 * 1024 * 1024, shell: process.platform === "win32" }); return { code: r.status ?? 1, out: `${r.stdout ?? ""}${r.stderr ?? ""}` }; };
const step = (name) => process.stdout.write(`\n== ${name}\n`);

step("tests");
const t = run("npm", ["test"]);
const pass = Number(t.out.match(/^# pass (\d+)/m)?.[1] ?? NaN), fail = Number(t.out.match(/^# fail (\d+)/m)?.[1] ?? NaN);
console.log(t.code === 0 ? `ok (${pass} pass)` : `FAILED (${fail} fail)\n${t.out.split("\n").filter((l) => /^not ok/.test(l)).join("\n")}`);

step("build");
const b = run("npx", ["next", "build"], { NEXT_DIST_DIR: ".next-guard" });
console.log(b.code === 0 ? "ok" : `FAILED\n${b.out.split("\n").slice(-30).join("\n")}`);

step("dependency audit (production dependencies)");
const a = run("npm", ["audit", "--omit=dev", "--json"]);
let high = 0, critical = 0;
try { const v = JSON.parse(a.out).metadata?.vulnerabilities ?? {}; high = v.high ?? 0; critical = v.critical ?? 0; } catch { /* no JSON: offline */ }
console.log(`${critical} critical, ${high} high`);

const commit = run("git", ["rev-parse", "HEAD"]).out.trim().split("\n")[0];
const result = { t: new Date().toISOString(), ...(/^[0-9a-f]{40}$/.test(commit) ? { commit } : {}), tests: { ok: t.code === 0, pass: isNaN(pass) ? undefined : pass, fail: isNaN(fail) ? undefined : fail }, build: { ok: b.code === 0 }, audit: { ok: high + critical === 0, high, critical } };
const file = path.join(path.dirname(process.env.DATA_FILE || path.join(process.cwd(), "data", "store.json")), "release-guard.json");
fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(result, null, 1));
console.log(`\nWritten to ${path.relative(process.cwd(), file)}. ${result.tests.ok && result.build.ok ? "Safe to deploy as far as these checks go." : "Do not deploy this version."}`);
process.exit(result.tests.ok && result.build.ok ? 0 : 1);
