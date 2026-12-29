/** npm run meta:setup: connects KCMAS to your Facebook Page and Instagram. You paste the token and the app secret (they stay hidden); it finds the Page,
 *  the Instagram account and the ad account, checks the permissions and fills in the META lines and PUBLIC_BASE_URL in webapp/.env. Other lines are left alone.
 *  It only reads at Meta: nothing is posted. Run it again when the token has ended. */
import "./env";
import fs from "node:fs";
import path from "node:path";
import { checkMeta, plain, HELPFUL } from "../src/lib/meta/setup";
import { adAccounts, adsProblem } from "../src/lib/ads/meta";
import { ask, secret, Stop } from "./ask";
import { netCode, whyClosed } from "../src/lib/reach";
import { offerAuto } from "./auto";

const FILE = process.env.ENV_FILE || path.join(process.cwd(), ".env"), EXAMPLE = path.join(process.cwd(), ".env.example"), HOME = "https://ops.krakacoal.com";
const read = (t: string, k: string) => t.match(new RegExp(`^${k}=(.*)$`, "m"))?.[1].trim().replace(/^(["'])(.*)\1$/, "$2") ?? "";
const put = (t: string, k: string, v: string) => (new RegExp(`^${k}=.*$`, "m").test(t) ? t.replace(new RegExp(`^${k}=.*$`, "m"), () => `${k}=${v}`) : `${t.replace(/\n*$/, "\n")}${k}=${v}\n`);
async function main() {
  const fresh = !fs.existsSync(FILE); let t = fs.readFileSync(fresh ? EXAMPLE : FILE, "utf8");
  const oldToken = read(t, "META_TOKEN") || read(t, "META_ADS_TOKEN"), oldSecret = read(t, "META_APP_SECRET"), keep = " (Enter keeps the saved one)";
  console.log("Paste with Cmd+V, then press Enter. You will not see the text: that is on purpose.\n");
  const token = (await secret(`Token${oldToken ? keep : ""}: `)) || oldToken; if (!token) throw new Stop("No token was given.");
  if (/\s/.test(token) || token.length < 50) throw new Stop("That does not look like a token. It is one long word of about 200 characters, without spaces.");
  const app = (await secret(`App secret${oldSecret ? keep : ""}: `)) || oldSecret; if (!/^[0-9a-f]{32}$/i.test(app)) throw new Stop("That does not look like an app secret. It has 32 letters and numbers.");
  console.log("\nAsking Meta ...");
  const version = read(t, "META_GRAPH_VERSION") || "v25.0", c = await checkMeta({ token, secret: app, version }).catch(async (e) => { const code = netCode(e); throw new Stop(code ? await whyClosed("Facebook", code) : plain(e)); });
  if (!c.pages.length) throw new Stop("The token works, but it cannot see a Facebook Page. In Business settings, System users: open the KCMAS user, press Assign assets, choose your Page and turn on content. Then generate the token again, with pages_show_list ticked.");
  let page = c.pages[0];
  if (c.pages.length > 1) { console.log("\nYour Pages:"); c.pages.forEach((p, i) => console.log(`  ${i + 1}. ${p.name}${p.instagram?.username ? ` (Instagram @${p.instagram.username})` : ""}`)); const n = +(await ask("Which one is for KrakaCoal? Type its number: ")); if (!c.pages[n - 1]) throw new Stop("That number is not in the list."); page = c.pages[n - 1]; }
  const fix: string[] = [], note: string[] = [];
  console.log(`\nok     Facebook Page: ${page.name}`);
  if (!page.canPost) fix.push("The KCMAS user may see the Page but not post on it. Assign the Page again with content turned on.");
  if (page.instagram) console.log(`ok     Instagram: ${page.instagram.username ? `@${page.instagram.username}` : page.instagram.id}`); else fix.push("No Instagram business account is linked to this Page. Link it in Meta Business Suite, Settings, and give the KCMAS user the Instagram account too.");
  if (c.missing?.length) fix.push(`The token has no permission for: ${c.missing.join(", ")}. Generate it again with these ticked.`); else if (c.missing) console.log("ok     permissions for posting"); else note.push("Meta did not say which permissions the token has. The first post will show it.");
  await adAccounts({ token, secret: app, version }).then((l) => { if (l.length) console.log(`ok     ad account: ${l[0].name} (${l[0].currency})${l.length > 1 ? `, and ${l.length - 1} more: pick one on the Marketing page` : ""}`); else note.push("No ad account is assigned to the KCMAS user, so the Marketing page stays without Meta's numbers. In Business settings, System users, KCMAS: Assign assets, Ad accounts, View performance. Then run this again."); }, (e) => { if (!c.helpful.includes("ads_read")) note.push(`Ads: ${adsProblem(e)}`); });
  for (const h of c.helpful) note.push(`Without ${h}, ${HELPFUL[h]}.`);
  if (c.endsAt) note.push(`This token ends on ${c.endsAt.toISOString().slice(0, 10)}. Generate a new one before that day and run this again.`); else if (c.missing) console.log("ok     the token has no end date");

  console.log(); const good = /^https:\/\/[^/\s]+$/, saved = read(t, "PUBLIC_BASE_URL").replace(/\/+$/, "");
  const base = good.test(saved) ? saved : ((await ask(`Address of KCMAS (Enter for ${HOME}): `)) || HOME).replace(/\/+$/, "");
  if (!good.test(base)) throw new Stop(`"${base}" is not an address like ${HOME}.`);
  const up = await fetch(`${base}/api/share`, { signal: AbortSignal.timeout(15_000), redirect: "manual" }).then(async (r) => r.status === 404 && (await r.text()) === "Not found", () => false);
  if (up) console.log(`ok     Instagram and Facebook can fetch files from ${base}`); else note.push(`${base} did not answer as KCMAS just now. Meta fetches each file from there, so KCMAS and the tunnel must run when a post is due. Start them and run this again to be sure.`);

  for (const [k, v] of [["META_TOKEN", token], ["META_APP_SECRET", app], ["META_PAGE_ID", page.id], ["PUBLIC_BASE_URL", base]] as const) t = put(t, k, v);
  const tmp = `${FILE}.new`; fs.writeFileSync(tmp, t, { mode: 0o600 }); fs.renameSync(tmp, FILE);
  for (const n of note) console.log(`note   ${n}`); for (const f of fix) console.log(`FIX    ${f}`);
  console.log(fix.length ? "\nSaved in webapp/.env, but posting will not work fully yet. Fix the points above and run this again." : "\nSaved in webapp/.env.");
  if (fix.length) process.exitCode = 1; else await offerAuto("meta", "Facebook and Instagram", true);
}
main().catch((e) => { console.error(`FIX    ${e instanceof Stop ? e.message : plain(e)}\n       Nothing was changed.`); process.exitCode = 1; }).finally(() => process.stdin.isTTY || process.stdin.destroy());
