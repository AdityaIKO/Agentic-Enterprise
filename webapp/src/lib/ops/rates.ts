/** Freight rates by chat: store a forwarder's message and show the estimate per lane. Used by Bot Operasi (/rate, /rates) and, when Bot Operasi is not set up, by the Leads bot. */
import { transactAsync, load, uid, audit } from "../store";
import { logFreightText, estimateFreight, laneKey } from "../agents/freight";
import { emit } from "../agents/bus";

const usd = (n: number) => `USD ${n.toLocaleString("en-US")}`;
const fmtDate = (iso?: string) => (iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }) : "no end date");
export const RATE_HELP = "Paste the forwarder's rates, one lane per line, for example:\nHamburg 40ft USD 3,450 valid until 30 Nov\nBusan 20ft USD 1,900 valid until 30 Nov";

export async function storeRates(text: string, by: string): Promise<string> {
  const today = new Date().toISOString().slice(0, 10);
  try {
    const r = await transactAsync(async (s) => {
      const x = await logFreightText(s, text, today, uid);
      if (x.added.length) emit(s, "freight.rate_added", "Logistics agent", { n: x.added.length });
      audit(s, "Logistics agent", "freight.added", `${x.added.length} quote(s) via the ${by}: ${x.byRules} by rules, ${x.byModel} by model${x.repeated ? `, ${x.repeated} already stored` : ""}${x.unread.length ? `, ${x.unread.length} line(s) not understood` : ""}`);
      return x;
    });
    const s = load(), lanes = [...new Map(r.added.map((x) => [`${x.lane}|${x.container}`, x])).values()];
    const est = lanes.map((x) => estimateFreight(s, x.lane, x.container, today)).filter(Boolean).map((e) => `${e!.lane} ${e!.container}: estimate now ${usd(e!.usd)} (range ${usd(e!.low)} to ${usd(e!.high)}, ${e!.n} quote(s))`);
    const out = [r.added.length ? `Stored ${r.added.length} rate(s):` : "No new rate stored.", ...r.added.map((x) => `- ${x.lane} · ${x.container} · ${usd(x.usd)} · valid to ${fmtDate(x.validTo)}${x.carrier ? ` · ${x.carrier}` : ""}${x.source === "model-read" ? " (read by the model: check it)" : ""}`)];
    if (r.repeated) out.push(`Already stored today: ${r.repeated}`);
    if (r.unread.length) out.push("", "Not understood:", ...r.unread.map((l) => `- ${l}`), "Write each lane on its own line, like: Hamburg 40ft USD 3,450 valid until 30 Nov");
    if (est.length) out.push("", ...est);
    return out.join("\n");
  } catch (e) { return `Could not store the rates: ${(e as Error).message}`; }
}

/** "/rates Hamburg": the current estimate for both container sizes and the latest quotes on that lane. */
export function ratesFor(port: string): string {
  if (!port.trim()) return "Which port? For example: /rates Hamburg";
  const s = load(), today = new Date().toISOString().slice(0, 10), k = laneKey(port);
  const rows = (s.freightRates ?? []).filter((r) => laneKey(r.lane) === k || laneKey(r.lane).startsWith(k)).sort((a, b) => b.quotedOn.localeCompare(a.quotedOn)).slice(0, 6);
  const est = (["20ft", "40ft"] as const).map((c) => estimateFreight(s, port, c, today)).filter(Boolean).map((e) => `${e!.container}: ${usd(e!.usd)} (range ${usd(e!.low)} to ${usd(e!.high)}, ${e!.n} quote(s)${e!.stale ? ", old quotes: ask the forwarder" : ""})`);
  if (!rows.length && !est.length) return `No freight quotes stored for ${port}. Add some with /rate.`;
  return [`Freight to ${port}`, ...(est.length ? ["Estimate now:", ...est] : []), ...(rows.length ? ["", "Latest quotes:", ...rows.map((r) => `- ${r.quotedOn.slice(0, 10)} ${r.container} ${usd(r.usd)} valid to ${fmtDate(r.validTo)}${r.carrier ? ` · ${r.carrier}` : ""}`)] : [])].join("\n");
}
