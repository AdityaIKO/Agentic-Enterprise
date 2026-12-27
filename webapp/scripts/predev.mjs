// Before "npm run dev": two copies of KCMAS on one computer would answer the same Telegram bots and write the same data file.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
if (process.platform === "darwin" && process.env.KCMAS_TWICE !== "yes" && fs.existsSync(path.join(os.homedir(), "Library/LaunchAgents/com.krakacoal.kcmas.plist"))) {
  console.log("\nKCMAS already runs by itself on this Mac, so you do not need this command. Just open the page.\nIs it running?      npm run autostart -- status\nNewest version:     npm run update\nTo stop it first:   npm run autostart -- off\n"); process.exit(1);
}
