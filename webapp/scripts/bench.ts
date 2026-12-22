// How well does the reader understand buyer messages, with the model that is set now?   npm run bench         (about a minute, ~200 short calls on your plan)
//   npm run bench -- rules     the same without a model
//   npm run bench -- show      also lists what went wrong
// Messages: bench/messages.ts (written with the app, 48) and bench/independent.json (written and labelled by another model, 60: set a was used to
// improve the app, set b was scored once before anything was changed for it). Use it before and after changing a model or a prompt. All messages are invented.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { MESSAGES } from "../bench/messages";

type Msg = { text: string; category: string | null; grade?: string | null; container?: string | null; qtyT?: number | null; country?: string | null; target?: number | null; status: string; set?: string };
const ROOT = process.cwd(), ENV = path.join(ROOT, ".env"), rules = process.argv.includes("rules"), show = process.argv.includes("show");
if (fs.existsSync(ENV)) for (const l of fs.readFileSync(ENV, "utf8").split("\n")) { const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/); if (m && /^AI_/.test(m[1]) && !(m[1] in process.env) && m[2] !== "") process.env[m[1]] = m[2].replace(/^["']|["']$/g, ""); }
process.env.DATA_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "kcmas-bench-")), "store.json");   // never your data
process.env.AI_PLAN_DAILY_CALLS = "1000"; process.env.AI_PLAN_PARALLEL ??= "6";

async function main() {
  const { extractRfq } = await import("../src/lib/ai/extract"), { readBuyerMessage } = await import("../src/lib/leads/read"), { addBuyerMessage, dealOf } = await import("../src/lib/leads/conversation"), { seedStore } = await import("../src/lib/seed"), { aiConfig } = await import("../src/lib/ai/gateway");
  if (!rules && !aiConfig()) { console.log("No model is set (AI_PROVIDER or AI_BASE_URL in .env). Use: npm run bench -- rules"); return; }
  const o = rules ? { cfg: null } : {}, all: Msg[] = [...(MESSAGES as unknown as Msg[]).map((m) => ({ ...m, set: "own" })), ...(JSON.parse(fs.readFileSync(path.join(ROOT, "bench", "independent.json"), "utf8")) as Msg[])];
  const sum = new Map<string, { ok: number; n: number; full: number; msgs: number; closed: number }>(), miss: string[] = [], q = [...all], t0 = Date.now();
  const one = async (m: Msg) => {
    const s = seedStore(), [x, r] = await Promise.all([extractRfq(m.text, s.products, { channel: "whatsapp", knownBuyer: false, priorOrders: 0, fieldsConsistentWithHistory: 0.5 }, o), readBuyerMessage(m.text, o)]);
    const b = { id: "b", name: "B", channels: [], languages: [], firstSeen: "", lastSeen: new Date().toISOString(), stage: "new", intent: { level: "cold", score: 0, reasons: [] }, interests: { categories: {}, products: {}, qtyT: [], destinations: {}, incoterms: {}, packaging: {}, targetVsListPct: [] }, counts: { inquiries: 0, quotes: 0, orders: 0, won: 0, lost: 0 }, flags: [], trust: null, timeline: [] } as unknown as Parameters<typeof addBuyerMessage>[1];
    addBuyerMessage(s, b, m.text, { model: r.usedModel ? { lang: r.lang, english: r.english, signalIds: r.signalIds } : undefined });
    const p = x.rfq, stage = dealOf(b).stage, status = b.doNotContact ? "stop" : stage === "lost" || stage === "paused" ? stage : "open", assumed = p.warnings.some((w) => /^Quantity not stated/.test(w));
    const got: Record<string, unknown> = { product: p.category, grade: p.productId, container: m.qtyT && !m.container ? null : p.container, tonnes: m.qtyT && !assumed ? p.qtyT : null, country: p.country, target: p.targetPriceUsdT, status: m.status === "lost" && status === "stop" ? "lost" : status };
    const want: Record<string, unknown> = { product: m.category ?? null, grade: m.grade ?? null, container: m.container ?? null, tonnes: m.qtyT ?? null, country: m.country ?? null, target: m.target ?? null, status: m.status }; if (m.category === "bbq-coconut") delete want.grade;   // one grade only
    const c = sum.get(m.set!) ?? { ok: 0, n: 0, full: 0, msgs: 0, closed: 0 }; sum.set(m.set!, c); let full = true; c.msgs++; if (m.status === "open" && status !== "open") c.closed++;
    for (const k of Object.keys(want)) { c.n++; if (got[k] === want[k]) c.ok++; else { full = false; miss.push(`${m.set} ${k}: expected ${want[k]}, read ${got[k]} | ${m.text.replace(/\s+/g, " ").slice(0, 80)}`); } } if (full) c.full++;
  };
  await Promise.all(Array.from({ length: 6 }, async () => { while (q.length) await one(q.shift()!); }));
  for (const [k, name] of [["own", "written with the app"], ["a", "independent, set a"], ["b", "independent, set b"]]) { const c = sum.get(k)!; console.log(`${name.padEnd(22)} fields ${((100 * c.ok) / c.n).toFixed(1)}%   messages fully right ${c.full} of ${c.msgs}   live buyers wrongly closed or paused ${c.closed}`); }
  if (show && miss.length) console.log(`\n${miss.sort().join("\n")}`); console.log(`\n${rules ? "rules only" : "with the model"}, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
main().catch((e) => { console.error((e as Error).message); process.exitCode = 1; });
