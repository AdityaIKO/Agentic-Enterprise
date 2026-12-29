/** npm run whatsapp:setup: brings the chats of your WhatsApp Business number into KCMAS. You paste the API key of your YCloud account (it stays hidden); this
 *  tells YCloud where KCMAS lives and which messages to send, and fills in the YCLOUD lines in webapp/.env. Nothing is sent to anybody.
 *  Run it BEFORE you connect the number at YCloud: the older chats come only once, right after connecting. */
import fs from "node:fs";
import path from "node:path";
import { connectHook, ycloud } from "../src/lib/ycloud";
import { ask, secret, Stop } from "./ask";

const FILE = process.env.ENV_FILE || path.join(process.cwd(), ".env"), HOME = "https://ops.krakacoal.com";
const read = (t: string, k: string) => t.match(new RegExp(`^${k}=(.*)$`, "m"))?.[1].trim().replace(/^(["'])(.*)\1$/, "$2") ?? "";
const put = (t: string, k: string, v: string) => (new RegExp(`^${k}=.*$`, "m").test(t) ? t.replace(new RegExp(`^${k}=.*$`, "m"), () => `${k}=${v}`) : `${t.replace(/\n*$/, "\n")}${k}=${v}\n`);
const plain = (e: unknown) => { const m = (e as Error).message ?? String(e); return /401|403|unauth|api.?key|forbidden/i.test(m) ? "YCloud does not accept this key. Copy it again: YCloud, Developers, API Keys." : /fetch failed|timeout|aborted|ENOTFOUND|ECONN/i.test(m) ? "YCloud did not answer. Check the internet connection and try again." : `YCloud says: ${m}`; };

async function main() {
  if (!fs.existsSync(FILE)) throw new Stop("webapp/.env is missing. Start KCMAS once, then run this again."); let t = fs.readFileSync(FILE, "utf8"); const old = read(t, "YCLOUD_API_KEY");
  console.log("From your YCloud account: Developers, API Keys. Paste with Cmd+V, then press Enter. You will not see it: that is on purpose.\n");
  const key = (await secret(`API key${old ? " (Enter keeps the saved one)" : ""}: `)) || old; if (key.length < 16 || /\s/.test(key)) throw new Stop("That does not look like an API key.");
  const base = (read(t, "PUBLIC_BASE_URL") || (await ask(`Address of KCMAS (Enter for ${HOME}): `)) || HOME).replace(/\/+$/, ""); if (!/^https:\/\/[^/\s]+$/.test(base)) throw new Stop(`"${base}" is not an address like ${HOME}.`);
  console.log("\nAsking YCloud ...");
  const nums = await ycloud<{ items?: { phoneNumber?: string; displayPhoneNumber?: string; verifiedName?: string }[] }>("GET", "/whatsapp/phoneNumbers?limit=20", undefined, { key }).catch((e) => { throw new Stop(plain(e)); }), list = nums.items ?? [];
  let own = list[0]; if (list.length > 1) { console.log("Your numbers there:"); list.forEach((n, i) => console.log(`  ${i + 1}. ${n.displayPhoneNumber ?? n.phoneNumber} ${n.verifiedName ?? ""}`)); own = list[+(await ask("Which one is for KrakaCoal? Type its number in the list: ")) - 1]; if (!own) throw new Stop("That number is not in the list."); }
  const hook = await connectHook({ key, url: `${base}/api/whatsapp/ycloud` }).catch((e) => { throw new Stop(plain(e)); });
  t = put(put(put(t, "YCLOUD_API_KEY", key), "YCLOUD_WEBHOOK_SECRET", hook.secret), "PUBLIC_BASE_URL", base); if (own?.phoneNumber) t = put(t, "YCLOUD_FROM", own.phoneNumber.replace(/\D/g, ""));
  const tmp = `${FILE}.new`; fs.writeFileSync(tmp, t, { mode: 0o600 }); fs.renameSync(tmp, FILE);
  console.log(`ok     the key works\nok     YCloud sends new messages to ${base}`); if (own) console.log(`ok     number: ${own.displayPhoneNumber ?? own.phoneNumber}`);
  console.log(`\nSaved in webapp/.env. Now restart KCMAS: npm run autostart -- restart\n${own ? "New chats appear on the WhatsApp page." : "Then connect your number at YCloud: Create channels, \"WhatsApp Business App Coexistence\", the way with the QR code. Scan it with the WhatsApp Business app and allow your chat history to be shared.\nThe chats appear on the WhatsApp page."}`);
}
main().catch((e) => { console.error(`FIX    ${e instanceof Stop ? e.message : plain(e)}\n       Nothing was changed.`); process.exitCode = 1; }).finally(() => process.stdin.isTTY || process.stdin.destroy());
