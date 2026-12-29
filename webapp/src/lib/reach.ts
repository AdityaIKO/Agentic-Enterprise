/** Slow and closed networks. Node gives up on an address after a quarter of a second; on a slow Wi-Fi or a far server that is too short, and every call
 *  then ends in "fetch failed" although the browser works. patient() gives each address five seconds, for the whole program. */
import net from "node:net";
export const PATIENCE = 5000;
export function patient(): void { net.setDefaultAutoSelectFamilyAttemptTimeout(PATIENCE); }

/** The code behind a "fetch failed": ETIMEDOUT, ENOTFOUND, a certificate code, or nothing when it is no network problem. */
export function netCode(e: unknown): string | undefined {
  const x = e as { name?: string; message?: string; code?: unknown; cause?: { code?: unknown; errors?: { code?: unknown }[] } }, c = x?.cause?.code ?? x?.cause?.errors?.[0]?.code;
  if (typeof c === "string") return c; if (x?.name === "TimeoutError" || /timeout|aborted/i.test(x?.message ?? "")) return "ETIMEDOUT"; return /fetch failed/i.test(x?.message ?? "") ? "no answer" : undefined;
}
const opens = (url: string) => fetch(url, { signal: AbortSignal.timeout(12_000), redirect: "manual" }).then(() => true, () => false);
/** Why a service did not answer, in words the owner can act on. Asks another site to tell a closed network from no internet at all. */
export async function whyClosed(name: string, code: string, other = "https://github.com/"): Promise<string> {
  if (/CERT|SIGNATURE|SSL|TLS/i.test(code)) return `This network opens the secure connection to ${name} on the way (${code}), so KCMAS does not send anything. Use another Wi-Fi or your phone's hotspot, then run this again.`;
  if (await opens(other)) return `The internet works, but this network does not let your Mac reach ${name} (${code}). Some office, campus and hotel networks block it. Connect the Mac to your phone's hotspot, then run this again.`;
  return `Your Mac has no internet connection now (${code}). Check the Wi-Fi, then run this again.`;
}
