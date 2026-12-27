/** npm run meta:setup: connects KCMAS to your Facebook Page and Instagram. You paste the token and the app secret (they stay hidden); it finds the Page and
 *  the Instagram account, checks the permissions and fills in the META lines and PUBLIC_BASE_URL in webapp/.env. Other lines are left alone.
 *  It only reads at Meta: nothing is posted. Run it again when the token has ended. */
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { checkMeta, plain, HELPFUL } from "../src/lib/meta/setup";

const FILE = process.env.ENV_FILE || path.join(process.cwd(), ".env"), EXAMPLE = path.join(process.cwd(), ".env.example"), HOME = "https://ops.krakacoal.com";
const read = (t: string, k: string) => t.match(new RegExp(`^${k}=(.*)$`, "m"))?.[1].trim().replace(/^(["'])(.*)\1$/, "$2") ?? "";
const put = (t: string, k: string, v: string) => (new RegExp(`^${k}=.*$`, "m").test(t) ? t.replace(new RegExp(`^${k}=.*$`, "m"), () => `${k}=${v}`) : `${t.replace(/\n*$/, "\n")}${k}=${v}\n`);
class Stop extends Error {}

let pipe: AsyncIterator<string> | undefined;
async function line(): Promise<string> { pipe ??= readline.createInterface({ input: process.stdin })[Symbol.asyncIterator](); const n = await pipe.next(); if (n.done) throw new Stop("There was no more input."); return n.value; }
async function ask(q: string): Promise<string> {
  if (!process.stdin.isTTY) { process.stdout.write(q); const a = await line(); process.stdout.write("\n"); return a.trim(); }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((ok, no) => { rl.once("SIGINT", () => { rl.close(); no(new Stop("Stopped.")); }); rl.question(q, (a) => { rl.close(); ok(a.trim()); }); });
}
/** Reads a secret without showing it. Key by key, because the terminal's own line input cuts long pastes. */
async function secret(q: string): Promise<string> {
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

async function main() {
  const fresh = !fs.existsSync(FILE); let t = fs.readFileSync(fresh ? EXAMPLE : FILE, "utf8");
  const oldToken = read(t, "META_TOKEN") || read(t, "META_ADS_TOKEN"), oldSecret = read(t, "META_APP_SECRET"), keep = " (Enter keeps the saved one)";
  console.log("Paste with Cmd+V, then press Enter. You will not see the text: that is on purpose.\n");
  const token = (await secret(`Token${oldToken ? keep : ""}: `)) || oldToken; if (!token) throw new Stop("No token was given.");
  if (/\s/.test(token) || token.length < 50) throw new Stop("That does not look like a token. It is one long word of about 200 characters, without spaces.");
  const app = (await secret(`App secret${oldSecret ? keep : ""}: `)) || oldSecret; if (!/^[0-9a-f]{32}$/i.test(app)) throw new Stop("That does not look like an app secret. It has 32 letters and numbers.");
  console.log("\nAsking Meta ...");
  const version = read(t, "META_GRAPH_VERSION") || "v25.0", c = await checkMeta({ token, secret: app, version }).catch((e) => { throw new Stop(plain(e)); });
  if (!c.pages.length) throw new Stop("The token works, but it cannot see a Facebook Page. In Business settings, System users: open the KCMAS user, press Assign assets, choose your Page and turn on content. Then generate the token again, with pages_show_list ticked.");
  let page = c.pages[0];
  if (c.pages.length > 1) { console.log("\nYour Pages:"); c.pages.forEach((p, i) => console.log(`  ${i + 1}. ${p.name}${p.instagram?.username ? ` (Instagram @${p.instagram.username})` : ""}`)); const n = +(await ask("Which one is for KrakaCoal? Type its number: ")); if (!c.pages[n - 1]) throw new Stop("That number is not in the list."); page = c.pages[n - 1]; }
  const fix: string[] = [], note: string[] = [];
  console.log(`\nok     Facebook Page: ${page.name}`);
  if (!page.canPost) fix.push("The KCMAS user may see the Page but not post on it. Assign the Page again with content turned on.");
  if (page.instagram) console.log(`ok     Instagram: ${page.instagram.username ? `@${page.instagram.username}` : page.instagram.id}`); else fix.push("No Instagram business account is linked to this Page. Link it in Meta Business Suite, Settings, and give the KCMAS user the Instagram account too.");
  if (c.missing?.length) fix.push(`The token has no permission for: ${c.missing.join(", ")}. Generate it again with these ticked.`); else if (c.missing) console.log("ok     permissions for posting"); else note.push("Meta did not say which permissions the token has. The first post will show it.");
  for (const h of c.helpful) note.push(`Without ${h}, ${HELPFUL[h]}.`);
  if (c.endsAt) note.push(`This token ends on ${c.endsAt.toISOString().slice(0, 10)}. Generate a new one before that day and run this again.`); else if (c.missing) console.log("ok     the token has no end date");

  console.log(); const base = (read(t, "PUBLIC_BASE_URL") || (await ask(`Address of KCMAS (Enter for ${HOME}): `)) || HOME).replace(/\/+$/, "");
  if (!/^https:\/\/[^/\s]+$/.test(base)) throw new Stop(`"${base}" is not an address like ${HOME}.`);
  const up = await fetch(`${base}/api/share`, { signal: AbortSignal.timeout(15_000), redirect: "manual" }).then(async (r) => r.status === 404 && (await r.text()) === "Not found", () => false);
  if (up) console.log(`ok     Instagram and Facebook can fetch files from ${base}`); else note.push(`${base} did not answer as KCMAS just now. Meta fetches each file from there, so KCMAS and the tunnel must run when a post is due. Start them and run this again to be sure.`);

  for (const [k, v] of [["META_TOKEN", token], ["META_APP_SECRET", app], ["META_PAGE_ID", page.id], ["PUBLIC_BASE_URL", base]] as const) t = put(t, k, v);
  const tmp = `${FILE}.new`; fs.writeFileSync(tmp, t, { mode: 0o600 }); fs.renameSync(tmp, FILE);
  for (const n of note) console.log(`note   ${n}`); for (const f of fix) console.log(`FIX    ${f}`);
  console.log(fix.length ? "\nSaved in webapp/.env, but posting will not work fully yet. Fix the points above and run this again." : "\nSaved in webapp/.env. Start KCMAS again (npm run autostart -- restart, or in its Terminal window), then open Content, Schedule, and tick \"posts by itself\" next to each place you want.");
  if (fix.length) process.exitCode = 1;
}
main().catch((e) => { console.error(`FIX    ${e instanceof Stop ? e.message : plain(e)}\n       Nothing was changed.`); process.exitCode = 1; }).finally(() => process.stdin.isTTY || process.stdin.destroy());
