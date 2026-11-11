import type { Store } from "../types";

/** Small knowledge graph + hybrid retrieval.
 *  Graph: buyer -PLACED-> order -CONTAINS-> product -SUPPLIED_BY-> supplier, order -SHIPPED_IN-> shipment. Used for buyer history and impact analysis ("if supplier X fails, which orders?").
 *  Retrieval: keyword (BM25) + hashed bag-of-words "vector" (cosine), fused by reciprocal rank fusion. Runs offline; a real embedding model can replace embed() later. */

export interface Node { id: string; type: "buyer" | "order" | "product" | "supplier" | "shipment"; label: string }
export interface Edge { from: string; to: string; rel: "PLACED" | "CONTAINS" | "SUPPLIED_BY" | "SHIPPED_IN" | "BACKUP_FOR" }
export interface Graph { nodes: Map<string, Node>; out: Map<string, Edge[]>; inn: Map<string, Edge[]> }

export function buildGraph(s: Store): Graph {
  const g: Graph = { nodes: new Map(), out: new Map(), inn: new Map() };
  const node = (n: Node) => g.nodes.set(n.id, n);
  const edge = (e: Edge) => { (g.out.get(e.from) ?? g.out.set(e.from, []).get(e.from)!).push(e); (g.inn.get(e.to) ?? g.inn.set(e.to, []).get(e.to)!).push(e); };
  for (const p of s.products) { node({ id: p.id, type: "product", label: p.name }); edge({ from: p.id, to: p.supplierId, rel: "SUPPLIED_BY" }); if (p.backupSupplierId) edge({ from: p.id, to: p.backupSupplierId, rel: "BACKUP_FOR" }); }
  for (const x of s.suppliers) node({ id: x.id, type: "supplier", label: x.name });
  for (const o of s.orders) {
    const b = `buyer:${o.buyer}`; node({ id: b, type: "buyer", label: o.buyer }); node({ id: o.id, type: "order", label: `${o.id} ${o.qtyT} t` });
    edge({ from: b, to: o.id, rel: "PLACED" }); edge({ from: o.id, to: o.productId, rel: "CONTAINS" });
  }
  for (const sh of s.shipments) { node({ id: sh.id, type: "shipment", label: `${sh.vessel}` }); edge({ from: sh.orderId, to: sh.id, rel: "SHIPPED_IN" }); }
  return g;
}

/** Everything an event touches: BFS along edges in both directions. */
export function neighbours(g: Graph, id: string, depth = 2): Node[] {
  const seen = new Set([id]); let frontier = [id];
  for (let d = 0; d < depth; d++) {
    const next: string[] = [];
    for (const n of frontier) for (const e of [...(g.out.get(n) ?? []), ...(g.inn.get(n) ?? [])]) for (const m of [e.from, e.to]) if (!seen.has(m)) { seen.add(m); next.push(m); }
    frontier = next;
  }
  seen.delete(id);
  return [...seen].map((i) => g.nodes.get(i)).filter((n): n is Node => Boolean(n));
}

/** Impact analysis: orders that depend on a supplier (directly through their product). */
export function ordersAffectedBySupplier(g: Graph, supplierId: string): Node[] {
  const prods = (g.inn.get(supplierId) ?? []).filter((e) => e.rel === "SUPPLIED_BY").map((e) => e.from);
  const orders = new Set<string>();
  for (const p of prods) for (const e of g.inn.get(p) ?? []) if (e.rel === "CONTAINS") orders.add(e.from);
  return [...orders].map((i) => g.nodes.get(i)!).filter(Boolean);
}

/** Buyer history used as the "consistency" signal in trust scoring. */
export function buyerHistory(s: Store, buyerName: string | null) {
  if (!buyerName) return { known: false, orders: 0, avgQtyT: 0, countries: [] as string[] };
  const low = buyerName.toLowerCase();
  const os = s.orders.filter((o) => o.buyer.toLowerCase().includes(low) || low.includes(o.buyer.toLowerCase()));
  return { known: os.length > 0, orders: os.length, avgQtyT: os.length ? os.reduce((a, o) => a + o.qtyT, 0) / os.length : 0, countries: [...new Set(os.map((o) => o.country))] };
}

// ---------------------------------------------------------------- hybrid retrieval
const tok = (t: string) => t.normalize("NFKC").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1);
export interface Doc { id: string; text: string }

export function bm25(docs: Doc[], query: string, k1 = 1.5, b = 0.75): Map<string, number> {
  const toks = docs.map((d) => tok(d.text)), N = docs.length, avg = toks.reduce((a, t) => a + t.length, 0) / Math.max(1, N);
  const df = new Map<string, number>(); for (const t of toks) for (const w of new Set(t)) df.set(w, (df.get(w) ?? 0) + 1);
  const out = new Map<string, number>();
  docs.forEach((d, i) => {
    let sc = 0; const tf = new Map<string, number>(); for (const w of toks[i]) tf.set(w, (tf.get(w) ?? 0) + 1);
    for (const q of tok(query)) { const f = tf.get(q) ?? 0; if (!f) continue; const idf = Math.log(1 + (N - (df.get(q) ?? 0) + 0.5) / ((df.get(q) ?? 0) + 0.5)); sc += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * toks[i].length / avg)); }
    out.set(d.id, sc);
  });
  return out;
}

const DIM = 256;
function hash(w: string) { let h = 2166136261; for (let i = 0; i < w.length; i++) { h ^= w.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export function embed(text: string): number[] {
  const v = new Array(DIM).fill(0);
  for (const w of tok(text)) { v[hash(w) % DIM] += 1; for (let i = 0; i + 3 <= w.length; i++) v[hash("#" + w.slice(i, i + 3)) % DIM] += 0.5; }   // word + character trigrams: tolerant to typos and inflections
  const n = Math.sqrt(v.reduce((a, x) => a + x * x, 0)) || 1; return v.map((x) => x / n);
}
const cos = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0);

/** Reciprocal-rank fusion of keyword and vector rankings. */
export function hybridSearch(docs: Doc[], query: string, k = 3): { id: string; score: number }[] {
  const kw = bm25(docs, query); const qv = embed(query);
  const vec = new Map(docs.map((d) => [d.id, cos(embed(d.text), qv)]));
  const rank = (m: Map<string, number>) => new Map([...m.entries()].sort((a, b) => b[1] - a[1]).map(([id], i) => [id, i + 1]));
  const rk = rank(kw), rv = rank(vec);
  return docs.map((d) => ({ id: d.id, score: (kw.get(d.id)! > 0 ? 1 / (60 + rk.get(d.id)!) : 0) + 1 / (60 + rv.get(d.id)!) })).sort((a, b) => b.score - a.score).slice(0, k);
}

/** Verified claims and policies as retrievable documents (what the content and quote agents may say). */
export function knowledgeDocs(s: Store): Doc[] {
  const docs: Doc[] = s.settings.verifiedClaims.map((c, i) => ({ id: `claim-${i}`, text: c }));
  const ALIAS: Record<string, string> = {   // multilingual glossary: lets Indonesian, Turkish, German, Dutch, Arabic, Korean and Japanese wording find the right product
    coconut: "batok kelapa arang kelapa hindistan cevizi kokosnuss kokos kokosnoot جوز الهند ココナッツ 코코넛 shisha hookah nargile",
    sawdust: "serbuk gergaji briket talaş sägemehl zaagsel نشارة おがくず 톱밥 briquette",
    hardwood: "kayu keras sert odun hartholz hardhout الخشب الصلب 硬木 경목 bbq restaurant lump",
  };
  for (const p of s.products) docs.push({ id: `prod-${p.id}`, text: `${p.name} ${p.category} ${p.spec} ${p.packing} ${ALIAS[p.category] ?? ""}` });
  return docs;
}
