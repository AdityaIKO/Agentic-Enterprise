/** Imported first by the content tests: points the store and the media folder at a throwaway directory. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kc-content-test-"));
process.env.DATA_FILE = path.join(dir, "store.json"); process.env.MEDIA_DIR = path.join(dir, "media"); process.env.TZ = "Asia/Jakarta";
export const TEST_DIR = dir;
