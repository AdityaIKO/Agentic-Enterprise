// Measure YOUR model on YOUR inquiries.   AI_BASE_URL=... AI_MODEL=... AI_API_KEY=... npx tsx bench/real.ts data/real_rfqs.jsonl
// Input: one JSON per line: {"text": "<buyer message>", "truth": {"productId": "coco-premium", "qtyT": 25, "incoterm": "FOB", "country": "Japan"}}
// Label only what the message actually says (use null for a field it does not state). Mask names, phone numbers and prices before you save the file. The file is never committed (data/ is git-ignored).
import fs from "node:fs";
import { parseRfq } from "../src/lib/agents/rfq";
import { extractRfq } from "../src/lib/ai/extract";
import { aiLog, aiUsage } from "../src/lib/ai/gateway";
import { seedStore } from "../src/lib/seed";

const file = process.argv[2]; if (!file) { console.error("usage: npx tsx bench/real.ts data/real_rfqs.jsonl"); process.exit(1); }
const rows = fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { text: string; truth: Record<string, unknown> });
const s = seedStore(); const F = ["productId", "qtyT", "incoterm", "country"];
const eq = (rfq: any, t: Record<string, unknown>, f: string) => (t[f] === null || t[f] === undefined ? true : f === "qtyT" ? rfq.qtyT !== null && Math.abs(rfq.qtyT - (t[f] as number)) < 0.01 : rfq[f] === t[f]);
(async () => {
  let rules = 0, pipe = 0; const ownerFlags: string[] = [];
  for (const r of rows) {
    if (F.every((f) => eq(parseRfq(r.text), r.truth, f))) rules++;
    const x = await extractRfq(r.text, s.products, { channel: "whatsapp", knownBuyer: false });
    if (F.every((f) => eq(x.rfq, r.truth, f))) pipe++;
    ownerFlags.push(...x.ownerFlags);
  }
  const u = aiUsage(aiLog());
  console.log(JSON.stringify({ n: rows.length, rulesOnlyRecordAccuracyPct: +(100 * rules / rows.length).toFixed(1), pipelineRecordAccuracyPct: +(100 * pipe / rows.length).toFixed(1), flaggedMessages: ownerFlags.length, modelCalls: u.calls, modelFailures: u.failures, p95Ms: u.p95ms, costUsd: +u.costUsd.toFixed(4), costPerMessageUsd: +(u.costUsd / rows.length).toFixed(5) }, null, 1));
})();
