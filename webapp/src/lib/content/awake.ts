/** An open Mac does not fall asleep by itself while posts wait for their turn or an edit runs, also on battery. Ten minutes at a time, so nothing stays behind
 *  when KCMAS stops. Closing the lid still puts it to sleep. KCMAS_AWAKE=off turns it off. */
import { spawn } from "node:child_process";
const g = globalThis as unknown as { __awakeUntil?: number };
export const mac = { platform: process.platform as string, run: (args: string[]) => { spawn("/usr/bin/caffeinate", args, { stdio: "ignore", detached: true }).on("error", () => undefined).unref(); } };
export function stayAwake(need: boolean, now = Date.now()): boolean {
  if (!need || mac.platform !== "darwin" || process.env.KCMAS_AWAKE === "off" || (g.__awakeUntil ?? 0) > now) return false;
  g.__awakeUntil = now + 9 * 60000; mac.run(["-i", "-t", "600"]); return true;
}
