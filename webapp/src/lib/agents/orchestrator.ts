/** Orchestrator: routes a request to the best specialist agent with a delegation score
 *  Score(agent, task) = w1*Capability + w2*Availability + w3*Performance - w4*Cost - w5*Risk   (all terms in 0..1)
 *  Capability comes from keyword/skill coverage; availability from open proposals (load); performance from the share of its past proposals the owner approved.
 *  The orchestrator only chooses WHO works; it cannot approve or execute anything. Hybrid structure: peers on the bus, supervisor for routing, owner on top. */
import type { Store } from "../types";

export const W = { cap: 0.4, avail: 0.2, perf: 0.2, cost: 0.1, risk: 0.1 };
export interface AgentSkill { id: string; skills: string[]; cost: number /* relative effort 0..1 */; risk: number /* impact if it errs 0..1 */ }

export const AGENTS: AgentSkill[] = [
  { id: "rfq", skills: ["rfq", "inquiry", "request", "quote request", "parse", "buyer message", "whatsapp", "email from buyer", "permintaan", "new message", "new inquiry", "pesan pembeli"], cost: 0.2, risk: 0.3 },
  { id: "quote", skills: ["price", "quote", "offer", "discount", "negotiate", "negotiation", "counter", "harga", "tawar", "% off", "percent off", "cheaper", "too expensive", "nego", "diskon", "mahal", "murah", "margin"], cost: 0.3, risk: 0.8 },
  { id: "procurement", skills: ["supplier", "purchase order", "po", "capacity", "backup supplier", "sourcing", "pemasok", "production", "stock", "produksi", "stok", "kapasitas"], cost: 0.3, risk: 0.6 },
  { id: "docs", skills: ["invoice", "packing list", "bill of lading", "hs code", "document", "certificate", "customs", "dokumen"], cost: 0.3, risk: 0.5 },
  { id: "logistics", skills: ["shipment", "vessel", "sailing", "roll", "container", "booking", "closing", "freight", "kapal", "ship", "eta", "arrive", "arrival", "port", "where is", "kontainer", "pelabuhan", "sampai kapan"], cost: 0.3, risk: 0.6 },
  { id: "finance", skills: ["payment", "down payment", "dp", "balance", "overdue", "cash", "cashflow", "pembayaran", "pay", "paid", "unpaid", "owe", "bayar", "tagihan", "lunas", "transfer", "money"], cost: 0.2, risk: 0.7 },
  { id: "leads", skills: ["lead", "prospect", "importer", "outreach", "find buyers", "calon pembeli", "new buyer", "new customer", "find customer", "buyers in", "customers in", "distributor", "pembeli baru", "cari pembeli"], cost: 0.2, risk: 0.2 },
  { id: "marketing", skills: ["ads", "campaign", "budget", "channel", "linkedin", "google ads", "iklan", "advert", "promote", "promosi"], cost: 0.2, risk: 0.3 },
  { id: "content", skills: ["caption", "instagram", "video", "image", "post", "social", "tiktok", "youtube", "translate", "konten", "reel", "photo", "picture", "story", "foto", "gambar", "postingan"], cost: 0.3, risk: 0.4 },
  { id: "briefing", skills: ["summary", "briefing", "today", "what needs", "approvals", "ringkasan", "what should i do", "hari ini", "apa yang harus"], cost: 0.1, risk: 0.1 },
];

/** A skill counts when it stands as a word, or starts one ("ship" in "shipping"); short ones only as a whole word, so "po" is not found in "report". */
const has = (text: string, k: string) => { const at = k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); return new RegExp(`(^|[^\\p{L}])${at}${k.length <= 3 ? "(?![\\p{L}])" : ""}`, "u").test(text); };
export function capability(a: AgentSkill, text: string) {
  const low = text.toLowerCase(); let hits = 0;
  for (const k of a.skills) if (has(low, k)) hits += k.includes(" ") ? 1.5 : 1;
  return Math.min(1, hits / 2);                      // two matching skills = full capability
}
export function availability(s: Store, id: string) { const open = s.proposals.filter((p) => p.status === "pending" && p.agent.toLowerCase().includes(id)).length; return Math.max(0, 1 - open / 10); }
export function performance(s: Store, id: string) {
  const d = s.proposals.filter((p) => p.status !== "pending" && p.agent.toLowerCase().includes(id)); if (d.length < 3) return 0.7;   // no history: neutral prior
  return d.filter((p) => p.status === "approved").length / d.length;
}

export function delegate(s: Store, text: string) {
  const rows = AGENTS.map((a) => {
    const cap = capability(a, text), av = availability(s, a.id), pf = performance(s, a.id);
    const score = W.cap * cap + W.avail * av + W.perf * pf - W.cost * a.cost - W.risk * a.risk * (cap > 0 ? 1 : 0);
    return { agent: a.id, capability: round(cap), availability: round(av), performance: round(pf), cost: a.cost, risk: a.risk, score: round(score) };
  }).sort((x, y) => y.score - x.score);
  const best = rows.find((r) => r.capability > 0);        // an agent that knows nothing about it is never the answer, however free it is
  return { chosen: best?.agent ?? null, ranking: rows, note: best ? undefined : "No agent knows this. Say it with other words, or decide it yourself." };
}
const round = (x: number) => Math.round(x * 1000) / 1000;
