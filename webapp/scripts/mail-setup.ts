/** npm run mail:setup: gives KCMAS its own mailbox, so the letters you approve go out by themselves. You type the address and paste its password (it stays
 *  hidden); this finds the mail servers, tries the login for sending and for reading, looks whether the domain is ready for mail, and sends one test letter to
 *  the mailbox itself. No buyer gets anything from here. */
import "./env";
import fs from "node:fs";
import dns from "node:dns/promises";
import path from "node:path";
import { packSecret, boxConfig, checkImap, checkSmtp, domainOfMail, FREE, isAddress, keepCopy, newId, sendLetter } from "../src/lib/mail/box";
import { ask, secret, Stop } from "./ask";
import { spawnSync } from "node:child_process";

const FILE = process.env.ENV_FILE || path.join(process.cwd(), ".env"), read = (t: string, k: string) => t.match(new RegExp(`^${k}=(.*)$`, "m"))?.[1].trim().replace(/^(["'])(.*)\1$/, "$2") ?? "";
const put = (t: string, k: string, v: string) => (new RegExp(`^${k}=.*$`, "m").test(t) ? t.replace(new RegExp(`^${k}=.*$`, "m"), () => `${k}=${v}`) : `${t.replace(/\n*$/, "\n")}${k}=${v}\n`);
/** Mail servers by the host that takes mail for the domain. */
const KNOWN: [RegExp, string, string, string][] = [[/hostinger/i, "Hostinger", "smtp.hostinger.com:465", "imap.hostinger.com:993"], [/titan\.email/i, "Titan", "smtp.titan.email:465", "imap.titan.email:993"], [/zoho\.eu/i, "Zoho", "smtppro.zoho.eu:465", "imappro.zoho.eu:993"], [/zoho/i, "Zoho", "smtppro.zoho.com:465", "imappro.zoho.com:993"], [/google/i, "Google Workspace", "smtp.gmail.com:465", "imap.gmail.com:993"]];
const why = (e: unknown, what: string) => { const x = e as { code?: string; message?: string; authenticationFailed?: boolean; responseText?: string }; return x.code === "EAUTH" || x.authenticationFailed ? `The mailbox does not accept this password for ${what}. Copy it again. It is the password of the mailbox, not of your hosting account.` : /ENOTFOUND|EDNS|ECONN|ETIMEDOUT|ESOCKET|timeout|NoConnection/i.test(`${x.code} ${x.message}`) ? `The mail server for ${what} did not answer (${x.code ?? "no answer"}). Some Wi-Fi networks block mail. Try your phone's hotspot.` : `The mail server for ${what} says: ${(x.responseText ?? x.message ?? "").slice(0, 160)}`; };
async function main() {
  if (!fs.existsSync(FILE)) throw new Stop("webapp/.env is missing. Start KCMAS once, then run this again."); let t = fs.readFileSync(FILE, "utf8"); const old = boxConfig({ MAIL_USER: read(t, "MAIL_USER"), MAIL_PASSWORD: read(t, "MAIL_PASSWORD"), MAIL_SMTP: read(t, "MAIL_SMTP"), MAIL_IMAP: read(t, "MAIL_IMAP") });
  const user = ((await ask(`E-mail address KCMAS writes from${old ? ` (Enter for ${old.user})` : ", for example sales@krakacoal.com"}: `)) || old?.user || "").toLowerCase(); if (!isAddress(user)) throw new Stop(`"${user}" is not an e-mail address.`);
  if (FREE.test(domainOfMail(user))) throw new Stop("Please use an address at your own domain, not a free one. Google and others forbid business letters to people who did not ask for them, and can close the account. Yours also holds your website and YouTube.");
  const same = old?.user === user, password = (await secret(`Password of this mailbox${same ? " (Enter keeps the saved one)" : ""}: `)) || (same ? old!.password : ""); if (!password) throw new Stop("No password was given.");
  const name = (await ask(`Name the reader sees (Enter for ${read(t, "MAIL_NAME") || "Iko, KrakaCoal"}): `)) || read(t, "MAIL_NAME") || "Iko, KrakaCoal";
  const place = (await ask(`Postal address under each letter${read(t, "MAIL_PLACE") ? ` (Enter for ${read(t, "MAIL_PLACE")})` : ". The United States ask for it; without it KCMAS writes only \"Central Java, Indonesia\" and sends nothing to the United States (Enter for none)"}: `)) || read(t, "MAIL_PLACE");
  if (/[\r\n"'<>#$\\`]/.test(name + place) || name.length > 60 || place.length > 200) throw new Stop("The name or the postal address is too long or has a sign that does not belong there.");
  const domain = domainOfMail(user), mx = (await dns.resolveMx(domain).catch(() => [])).map((x) => x.exchange).join(" "), hit = KNOWN.find(([re]) => re.test(mx)); let smtp = same ? read(t, "MAIL_SMTP") : hit?.[2] ?? "", imap = same ? read(t, "MAIL_IMAP") : hit?.[3] ?? "";
  if (process.env.MAIL_TEST_SMTP) { smtp = process.env.MAIL_TEST_SMTP; imap = process.env.MAIL_TEST_IMAP!; }
  if (!smtp) { console.log(mx ? `\nMail for ${domain} goes to ${mx.split(" ")[0]}. I do not know this provider.` : `\nNo mail server is set for ${domain} yet, so answers would not arrive.`); smtp = await ask("Outgoing server (SMTP, for example smtp.hostinger.com:465): "); imap = await ask("Incoming server (IMAP, for example imap.hostinger.com:993): "); }
  const b = boxConfig({ MAIL_USER: user, MAIL_PASSWORD: packSecret(password), MAIL_SMTP: smtp, MAIL_IMAP: imap, MAIL_NAME: name, MAIL_PLACE: place }); if (!b) throw new Stop("The server names do not look right.");
  console.log(`\nTrying ${b.smtp.host} and ${b.imap.host} ...`);
  await checkSmtp(b).catch((e) => { throw new Stop(why(e, "sending")); }); console.log("ok     sending works"); await checkImap(b).catch((e) => { throw new Stop(why(e, "reading")); }); console.log("ok     reading works, so KCMAS sees who answered");
  // without these two, letters land in spam or answers get lost: then nothing is saved. A lookup that got no answer at all is only a note
  const note: string[] = [], find = async (name: string, re: RegExp): Promise<boolean | undefined> => { try { return (await dns.resolveTxt(name)).some((x) => re.test(x.join(""))); } catch (e) { return ["ENODATA", "ENOTFOUND"].includes((e as { code?: string }).code ?? "") ? false : undefined; } };
  const mxThere = mx ? true : await dns.resolveMx(domain).then((x) => x.length > 0, (e) => (["ENODATA", "ENOTFOUND"].includes(e.code) ? false : undefined)), spf = await find(domain, /^v=spf1/i), dmarc = await find(`_dmarc.${domain}`, /^v=DMARC1/i), lookup = await dns.resolveMx("gmail.com").then((x) => x.length > 0, () => false), gaps = !lookup ? [] : [mxThere === false ? "MX (without it answers cannot arrive)" : "", spf === false ? "SPF, a TXT record that starts with v=spf1 (without it letters land in spam)" : ""].filter(Boolean);
  if (gaps.length && !process.env.MAIL_TEST_SMTP) throw new Stop(`The login works, but the domain ${domain} is not ready for mail. Missing: ${gaps.join("; ")}. Your mail provider shows the records to copy. Add them at Cloudflare, under DNS, wait 10 minutes and run this again.`);
  if (mxThere && spf) console.log("ok     the domain is ready: answers arrive, and it says who may send (MX, SPF)"); else note.push("I could not look up the mail records of the domain. Run this again later to be sure."); if (dmarc) console.log("ok     DMARC is set"); else if (dmarc === false && lookup) note.push(`Better with one more record at Cloudflare, under DNS: type TXT, name _dmarc, value v=DMARC1; p=none (Google and Outlook look for it).`);
  for (const [k, v] of [["MAIL_USER", b.user], ["MAIL_PASSWORD", packSecret(password)], ["MAIL_SMTP", smtp], ["MAIL_IMAP", imap], ["MAIL_NAME", name], ["MAIL_PLACE", place]] as const) t = put(t, k, v); const tmp = `${FILE}.new`; fs.writeFileSync(tmp, t, { mode: 0o600 }); fs.renameSync(tmp, FILE);
  const test = !/^n/i.test(await ask(`\nSend one test letter to yourself, ${b.user}? (Enter = yes, n = no) `).catch(() => "n"));
  if (test) { const l = { to: b.user, subject: "Test letter from KCMAS", text: `This is how a letter from KCMAS arrives.\n\nKind regards,\n${b.name}\n${b.place}` }, id = newId(b.user); await sendLetter(b, l, id).then(() => console.log(`ok     test letter sent. Look into ${b.user}, also under spam`), (e) => note.push(`The test letter did not go out: ${(e as Error).message}`)); await keepCopy(b, l, id, new Date()).then(() => console.log("ok     a copy is under Sent"), () => note.push("The copy could not be put under Sent.")); }
  for (const n of note) console.log(`note   ${n}`); console.log("\nSaved in webapp/.env.");
  if (process.platform === "darwin" || process.env.KCMAS_TEST_MAC === "1") spawnSync(process.execPath, [path.join(process.cwd(), "scripts", "autostart.mjs"), "restart", "--if-on"], { stdio: "inherit" });
  console.log("Nothing goes to a buyer without your yes: under each letter the button is now \"Approve and send\".");
}
main().catch((e) => { console.error(`FIX    ${e instanceof Stop ? e.message : (e as Error).message}\n       Nothing was changed.`); process.exitCode = 1; }).finally(() => process.stdin.isTTY || process.stdin.destroy());
