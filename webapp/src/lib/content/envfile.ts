/** The names and values of webapp/.env as it is on the disk now (KCMAS itself keeps what it read when it started). On the server only; no value is ever shown. */
import fs from "node:fs";
import path from "node:path";
export function envFile(file = process.env.ENV_FILE || path.join(process.cwd(), ".env")): Record<string, string> { try { return Object.fromEntries([...fs.readFileSync(file, "utf8").matchAll(/^\s*([A-Z_]+)=[ \t]*(.*)$/gm)].map((m) => [m[1], m[2].trim().replace(/^(["'])(.*)\1$/, "$2")])); } catch { return {}; } }
