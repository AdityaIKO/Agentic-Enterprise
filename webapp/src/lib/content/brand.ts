/** The brand mark used as the corner watermark. The owner can replace the bundled logomark by sending a PNG to the content bot with the caption "logo". */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import type { Store } from "../types";
import { contentSettings } from "./plan";

/** Makes the stored logo the one used in every edit (call inside a store transaction). */
export const useLogo = (s: Store, file: string) => { s.settings.content = { ...contentSettings(s), logo: file }; };
import { MEDIA_DIR, rel } from "./media";

/** Checks and stores a new logo. A transparent PNG is best; a picture without transparency is accepted with a note. */
export async function saveLogo(data: Buffer): Promise<{ ok: true; file: string; note: string } | { ok: false; error: string }> {
  const meta = await sharp(data).metadata().catch(() => null);
  if (!meta || !meta.width || !meta.height) return { ok: false, error: "That file is not a picture I can read. Send the logo as a PNG file." };
  if (Math.min(meta.width, meta.height) < 200) return { ok: false, error: `The logo is ${meta.width}x${meta.height}; send one at least 200 px on each side so it stays sharp.` };
  const dir = path.join(MEDIA_DIR, "brand"); fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "logo.png");
  await sharp(data).png().toFile(file);
  const ratio = meta.width / meta.height;
  return { ok: true, file: rel(file), note: [meta.hasAlpha ? "" : "It has no transparent background, so its square will show in the corner; a transparent PNG looks cleaner.", Math.abs(Math.log(ratio)) > 0.2 ? "It is not square; it will be fitted into a square corner spot." : ""].filter(Boolean).join(" ") };
}
