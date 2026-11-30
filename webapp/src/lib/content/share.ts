/** Short-lived public links to finished renders, so Instagram and Facebook can fetch a file from ops.krakacoal.com without the app password.
 *  A link names one render file and an expiry, signed with a key kept next to the data file. Nothing else under /api/share is reachable. */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR, dirs, mediaPath } from "./media";

function key(): Buffer {
  const f = path.join(DATA_DIR, "share.key");
  if (!fs.existsSync(f)) { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(f, crypto.randomBytes(32).toString("hex"), { mode: 0o600 }); }
  return Buffer.from(fs.readFileSync(f, "utf8").trim(), "hex");
}
const sign = (file: string, exp: number) => crypto.createHmac("sha256", key()).update(`${file}\n${exp}`).digest("base64url");

/** https://<PUBLIC_BASE_URL>/api/share?f=...&e=...&s=..., valid for ttlSec. */
export function shareUrl(file: string, ttlSec = 3600, base = process.env.PUBLIC_BASE_URL, now = Date.now()): string {
  if (!base) throw new Error("PUBLIC_BASE_URL is not set in webapp/.env (for example https://ops.krakacoal.com)");
  const exp = Math.floor(now / 1000) + ttlSec, q = new URLSearchParams({ f: file, e: String(exp), s: sign(file, exp) });
  return `${base.replace(/\/$/, "")}/api/share?${q}`;
}
/** The absolute path a valid link points to, or null (bad signature, expired, or not a render). */
export function checkShare(f: string | null, e: string | null, s: string | null, now = Date.now()): string | null {
  if (!f || !e || !s || !/^\d+$/.test(e) || +e * 1000 < now) return null;
  const want = sign(f, +e); if (want.length !== s.length || !crypto.timingSafeEqual(Buffer.from(want), Buffer.from(s))) return null;
  let p: string; try { p = mediaPath(f); } catch { return null; }
  if (!p.startsWith(dirs.renders + path.sep) || !fs.existsSync(p)) return null;
  return p;
}
