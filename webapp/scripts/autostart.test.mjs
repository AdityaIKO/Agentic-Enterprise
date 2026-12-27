import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { guarded, plist, stableNode, LABEL } from "./autostart.mjs";

test("automatic start: the description for macOS holds the program, restarts it, and carries no secret", () => {
  const x = plist({ label: LABEL, args: ["/opt/homebrew/bin/node", "/Users/a & b/KCMAS/webapp/scripts/live.mjs"], keep: true, env: { PATH: "/usr/bin:/bin" }, log: "/tmp/k.log", cwd: "/Users/a & b/KCMAS/webapp" });
  assert.match(x, /<key>Label<\/key><string>com\.krakacoal\.kcmas<\/string>/); assert.match(x, /a &amp; b/); assert.ok(!/a & b/.test(x)); assert.match(x, /<key>KeepAlive<\/key><true\/>/); assert.match(x, /<key>RunAtLoad<\/key><true\/>/);
  assert.ok(!/TOKEN|PASSWORD|SECRET|KEY<\/key><string>/.test(x)); assert.ok(!/KeepAlive/.test(plist({ label: "x", args: ["a"], keep: false, log: "l", cwd: "c" })), "opening the page happens once per login, not in a loop");
});
test("automatic start: folders that macOS guards are refused, others are fine", () => {
  assert.equal(guarded("/Users/a/Desktop/KCMAS/webapp", "/Users/a"), "Desktop"); assert.equal(guarded("/Users/a/Documents/x", "/Users/a"), "Documents"); assert.equal(guarded("/Users/a/Projects/KCMAS/webapp", "/Users/a"), null); assert.equal(guarded("/Users/a/DesktopTools/x", "/Users/a"), null);
});
test("automatic start: Homebrew's link is used instead of the folder of one version", () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "kcmas-node-")), real = path.join(d, "Cellar-node-22"), link = path.join(d, "node"); fs.writeFileSync(real, ""); fs.symlinkSync(real, link);
  assert.equal(stableNode(real, [path.join(d, "none"), link]), link); assert.equal(stableNode(real, []), real); fs.rmSync(d, { recursive: true });
});
