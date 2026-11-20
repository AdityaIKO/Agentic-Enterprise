/** Buyer phone numbers. A number is stored three ways and never in plain text:
 *   - masked  (+49 15••••6789) for every list, notice, export and Telegram reply;
 *   - hash    (keyed HMAC) so the same number always maps to the same buyer, without keeping the number readable;
 *   - sealed  (AES-256-GCM) so the owner can see the full number on the Customers page after entering the passkey.
 *  The key comes from CONTACT_KEY in .env. Without it, a random key is created once in a file next to the data file (contact.key, owner-only permissions).
 *  Limits, said plainly: anyone who has both the data file and the key can read the numbers; the passkey guards the web page, not the disk. */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const dataDir = () => path.dirname(process.env.DATA_FILE || path.join(process.cwd(), "data", "store.json"));
let secretCache: Buffer | null = null;
function secret(): Buffer {
  if (secretCache) return secretCache;
  const env = process.env.CONTACT_KEY;
  if (env && env.trim().length >= 16) return (secretCache = crypto.createHash("sha256").update(env.trim()).digest());
  const file = path.join(dataDir(), "contact.key");
  try { secretCache = Buffer.from(fs.readFileSync(file, "utf8").trim(), "hex"); if (secretCache.length === 32) return secretCache; } catch { /* created below */ }
  fs.mkdirSync(dataDir(), { recursive: true });
  const k = crypto.randomBytes(32); fs.writeFileSync(file, k.toString("hex"), { mode: 0o600 });
  return (secretCache = k);
}
const sub = (label: string) => crypto.createHmac("sha256", secret()).update(label).digest();

export type PhoneCheck = { ok: true; digits: string } | { ok: false; error: string };
/** Accepts +49 151 2345 6789, 0049..., 49151..., with spaces, dashes or brackets. A number starting with a single 0 has no country code and is refused. */
export function normalisePhone(raw: string): PhoneCheck {
  const t = (raw ?? "").trim(); if (!t) return { ok: false, error: "Send the buyer's WhatsApp number." };
  if (/[a-z]/i.test(t.replace(/^(wa|whatsapp|tel|phone)\s*[:.]?\s*/i, ""))) return { ok: false, error: "That does not look like a phone number." };
  let d = t.replace(/\D/g, "");
  if (t.startsWith("00")) d = d.slice(2);
  else if (!t.startsWith("+") && d.startsWith("0")) return { ok: false, error: "Add the country code, for example +62 812 3456 7890 or +49 151 2345 6789." };
  if (d.length < 8 || d.length > 15) return { ok: false, error: "A WhatsApp number has 8 to 15 digits including the country code." };
  return { ok: true, digits: d };
}

/** Country from the phone's country code: for display and as a language hint, nothing else. */
const CC: [string, string][] = [["961", "Lebanon"], ["962", "Jordan"], ["963", "Syria"], ["964", "Iraq"], ["965", "Kuwait"], ["966", "Saudi Arabia"], ["967", "Yemen"], ["968", "Oman"], ["970", "Palestine"], ["971", "United Arab Emirates"], ["973", "Bahrain"], ["974", "Qatar"], ["212", "Morocco"], ["213", "Algeria"], ["216", "Tunisia"], ["218", "Libya"], ["20", "Egypt"], ["90", "Turkey"], ["49", "Germany"], ["31", "Netherlands"], ["32", "Belgium"], ["33", "France"], ["34", "Spain"], ["39", "Italy"], ["30", "Greece"], ["44", "United Kingdom"], ["48", "Poland"], ["380", "Ukraine"], ["7", "Russia or Kazakhstan"], ["82", "South Korea"], ["81", "Japan"], ["86", "China"], ["62", "Indonesia"], ["60", "Malaysia"], ["65", "Singapore"], ["66", "Thailand"], ["84", "Vietnam"], ["63", "Philippines"], ["91", "India"], ["92", "Pakistan"], ["61", "Australia"], ["64", "New Zealand"], ["1", "United States or Canada"], ["55", "Brazil"], ["52", "Mexico"], ["27", "South Africa"], ["234", "Nigeria"], ["254", "Kenya"]].sort((a, b) => b[0].length - a[0].length) as [string, string][];
const ccOf = (d: string) => CC.find(([c]) => d.startsWith(c))?.[0] ?? d.slice(0, 2);
export function countryOf(digits: string) { return CC.find(([c]) => digits.startsWith(c))?.[1]; }
export function maskPhone(d: string) { if (d.length <= 6) return "+••••"; const cc = ccOf(d), rest = d.slice(cc.length); return `+${cc} ${rest.slice(0, 2)}${"•".repeat(Math.max(2, rest.length - 6))}${rest.slice(-4)}`; }
export function phoneHash(d: string) { return crypto.createHmac("sha256", sub("phone-id")).update(d).digest("hex").slice(0, 24); }

export interface SealedPhone { masked: string; hash: string; enc: string }
export function sealPhone(d: string): SealedPhone {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", sub("phone-seal"), iv);
  const ct = Buffer.concat([c.update(d, "utf8"), c.final()]);
  return { masked: maskPhone(d), hash: phoneHash(d), enc: Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64") };
}
export function openPhone(enc: string): string | null {
  try {
    const b = Buffer.from(enc, "base64"), dc = crypto.createDecipheriv("aes-256-gcm", sub("phone-seal"), b.subarray(0, 12));
    dc.setAuthTag(b.subarray(12, 28)); return Buffer.concat([dc.update(b.subarray(28)), dc.final()]).toString("utf8");
  } catch { return null; }
}
/** The buyer id for a phone number: stable, and it reveals nothing about the number. */
export const phoneBuyerId = (hash: string) => `b-p-${hash.slice(0, 12)}`;

// ------------------------------------------------------------------ passkey for showing full numbers
export interface Passkey { salt: string; hash: string; setAt: string }
export const PASSKEY_MIN = 6;
export function makePasskey(p: string): Passkey {
  const salt = crypto.randomBytes(16).toString("hex");
  return { salt, hash: crypto.scryptSync(p, salt, 32).toString("hex"), setAt: new Date().toISOString() };
}
export function checkPasskey(p: string, k: Passkey | undefined): boolean {
  if (!k || typeof p !== "string" || !p) return false;
  const got = crypto.scryptSync(p, k.salt, 32), want = Buffer.from(k.hash, "hex");
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}
/** Wrong passkeys: after 5 in 15 minutes, the page refuses for 15 minutes (per server process). */
const g = globalThis as unknown as { __passFails?: number[] };
export function passkeyLocked(now = Date.now()) { const f = (g.__passFails ??= []).filter((t) => now - t < 15 * 60000); g.__passFails = f; return f.length >= 5; }
export function passkeyFailed(now = Date.now()) { (g.__passFails ??= []).push(now); }
export function passkeyReset() { g.__passFails = []; }
