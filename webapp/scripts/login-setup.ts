/** npm run login:setup: connects the login of KCMAS to the admin accounts of the website, and sets the emergency password when there is none.
 *  It looks up the public key that the website's own admin page gives to every visitor (it is not a secret), checks it with Google and with the website,
 *  and writes it into webapp/.env. Other lines in .env are left alone. Another address: npm run login:setup -- https://example.com */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { authSetup } from "../src/lib/auth/session";
import { probe } from "../src/lib/auth/website";

const FILE = process.env.ENV_FILE || path.join(process.cwd(), ".env"), EXAMPLE = path.join(process.cwd(), ".env.example");
const read = (t: string, k: string) => t.match(new RegExp(`^${k}=(.*)$`, "m"))?.[1].trim().replace(/^(["'])(.*)\1$/, "$2") ?? "";
const put = (t: string, k: string, v: string) => (new RegExp(`^${k}=.*$`, "m").test(t) ? t.replace(new RegExp(`^${k}=.*$`, "m"), () => `${k}=${v}`) : `${t.replace(/\n*$/, "\n")}${k}=${v}\n`);
const get = (u: string) => fetch(u, { signal: AbortSignal.timeout(20_000), headers: { "user-agent": "Mozilla/5.0" } });

/** The keys found on the admin page and in the scripts it loads. */
export async function findKeys(site: string): Promise<{ site: string; keys: string[] }> {
  const r = await get(`${site}/admin`).catch(() => { throw new Error(`${site} did not answer. Check the address and the internet connection.`); }); if (!r.ok) throw new Error(`${site}/admin answered with HTTP ${r.status}.`);
  const at = new URL(r.url), html = await r.text(), files = [...new Set([...html.matchAll(/(?:src|href)="([^"]+\.js[^"]*)"/g)].map((m) => new URL(m[1].replace(/&amp;/g, "&"), at)).filter((u) => u.origin === at.origin).map(String))].slice(0, 60);
  const texts = [html, ...(await Promise.all(files.map((f) => get(f).then((x) => (x.ok ? x.text() : "")).catch(() => ""))))];
  return { site: at.origin, keys: [...new Set(texts.flatMap((t) => t.match(/AIza[0-9A-Za-z_-]{35}/g) ?? []))] };
}

async function main() {
  const fresh = !fs.existsSync(FILE); let t = fs.readFileSync(fresh ? EXAMPLE : FILE, "utf8"); const arg = process.argv[2]?.trim();
  const wanted = (arg || read(t, "SITE_URL") || "https://krakacoal.com").replace(/\/+$/, ""); if (!/^https?:\/\//.test(wanted)) throw new Error(`"${wanted}" is not a web address. Write it with https:// in front.`);
  console.log(`Looking at ${wanted}/admin ...`);
  const found = await findKeys(wanted), password = read(t, "APP_PASSWORD") || crypto.randomBytes(15).toString("base64url"), made = !read(t, "APP_PASSWORD"), tries = [...new Set([read(t, "SITE_FIREBASE_API_KEY"), ...found.keys].filter(Boolean))];
  let site = found.site, key = "", why = "no key was found on that page";
  for (const k of tries) { const p = await probe(authSetup({ ...process.env, APP_PASSWORD: password, SITE_URL: site, SITE_FIREBASE_API_KEY: k }).website!); if (p.key.ok) { if (!p.site.ok) { why = `${p.site.message}${p.site.detail ? ` (${p.site.detail})` : ""}`; continue; } key = k; break; } why = p.key.why === "setup" && /wrong key/.test(p.key.message) ? "Google does not know the key on that page" : p.key.message; }
  if (made) t = put(t, "APP_PASSWORD", password); if (key) { t = put(t, "SITE_URL", site); t = put(t, "SITE_FIREBASE_API_KEY", key); }
  const tmp = `${FILE}.new`; fs.writeFileSync(tmp, t, { mode: fresh ? 0o600 : fs.statSync(FILE).mode }); fs.renameSync(tmp, FILE);
  if (made) console.log("ok     an emergency password was made. It is the line APP_PASSWORD in webapp/.env: copy it into your password manager");
  if (!key) { console.log(`FIX    the website's accounts are not connected: ${why}\n       KCMAS still opens with the password in webapp/.env.`); process.exitCode = 1; return; }
  console.log(`ok     connected to the admin accounts of ${site}\n\nStart KCMAS again. The login page then takes the same e-mail and password as ${site}/admin.`);
}
main().catch((e) => { console.error(`FIX    ${(e as Error).message}\n       Nothing was changed.`); process.exitCode = 1; });
