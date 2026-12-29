/** The last question of a setup command: may KCMAS post there by itself? On Yes it is switched on and KCMAS starts again, so nothing is left to click. */
import { spawnSync } from "node:child_process";
import path from "node:path";
import type { Net } from "../src/lib/content/channels";
import { ask } from "./ask";

export async function offerAuto(net: Net, name: string, restart: boolean): Promise<void> {
  try { await question(net, name); } catch (e) { console.log(`note   The connection is saved, but it could not be switched on from here (${(e as Error).message.slice(0, 160)}). Use Content, For you to post, "Switch it on".`); }
  if (!restart) return;
  if (process.platform !== "darwin" && process.env.KCMAS_TEST_MAC !== "1") { console.log("note   Start KCMAS again, so it uses the new connection."); return; }
  spawnSync(process.execPath, [path.join(process.cwd(), "scripts", "autostart.mjs"), "restart", "--if-on"], { stdio: "inherit" });
}
async function question(net: Net, name: string): Promise<void> {
  const { load, transact } = await import("../src/lib/store"), { contentSettings } = await import("../src/lib/content/plan"), { switchOn } = await import("../src/lib/content/autohelp");
  const pilot = !!contentSettings(load()).autopilot, a = await ask(`\nLet KCMAS post to ${name} by itself? ${pilot ? "The Autopilot is on, so what passes every check goes out without asking you" : "Each post still waits for your OK"}. (Enter = yes, n = no) `).catch(() => "n"), yes = !/^n/i.test(a);
  if (yes) { const n = transact((s) => switchOn(s, net)).length; console.log(n ? `ok     KCMAS posts to ${name} by itself, ${pilot ? "the Autopilot is on" : "after your OK"}` : `note   No place on ${name} is chosen under Content, Schedule. Tick one there.`); }
  else console.log(`note   Not switched on. Later: Content, For you to post, "Switch it on".`);
}
