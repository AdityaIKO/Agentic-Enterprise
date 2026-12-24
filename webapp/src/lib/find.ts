/** Quick search over the business records, pure. Every word must match; the best matches come first. Phone numbers are never searched or shown. */
import type { Store } from "./types";
import { CATEGORY_LABEL } from "./agents/rfq";
import { STAGE_NAME, liveRecords } from "./agents/registry";
import { usd } from "./format";

export interface Hit { kind: string; title: string; note: string; href: string }
export function find(s: Store, q: string, max = 12): Hit[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6); if (!words.length || q.trim().length < 2) return [];
  const all: (Hit & { text: string })[] = [
    ...s.proposals.filter((p) => p.status === "pending").map((p) => ({ kind: "Decision", title: p.title, note: `${p.id}, ${p.agent}`, href: `/#${p.id}`, text: p.summary })),
    ...Object.values(s.buyers ?? {}).map((b) => ({ kind: "Customer", title: b.name, note: [b.code, b.interest?.level ? `interest ${b.interest.level}` : ""].filter(Boolean).join(", "), href: `/customers/${b.id}`, text: "" })),
    ...s.inquiries.map((i) => ({ kind: "Inquiry", title: `${i.id} ${i.parsed.buyerName ?? ""}`.trim(), note: [i.parsed.category ? CATEGORY_LABEL[i.parsed.category] : "", i.parsed.qtyT ? `${i.parsed.qtyT} t` : "", i.parsed.destination ?? i.parsed.country ?? "", i.status].filter(Boolean).join(", "), href: `/inquiries/${i.id}`, text: i.raw.slice(0, 400) })),
    ...s.orders.map((o) => ({ kind: "Order", title: `${o.id} ${o.buyer}`, note: `${o.qtyT} t to ${o.destination}, ${o.status}`, href: `/orders/${o.id}`, text: o.country })),
    ...s.invoices.map((i) => ({ kind: "Invoice", title: i.id, note: `${usd(i.amountUsd)}, ${i.paid ? "paid" : `due ${i.due}`}`, href: "/finance", text: s.orders.find((o) => o.id === i.orderId)?.buyer ?? "" })),
    ...s.leads.map((l) => ({ kind: "Lead", title: l.companyName, note: `${l.country}, tier ${l.tier}, ${l.status}`, href: `/leads/${l.id}`, text: [l.website, l.contactName, l.type].filter(Boolean).join(" ") })),
    ...liveRecords(s).map((r) => ({ kind: "Registry", title: `${r.id} ${r.name}`, note: STAGE_NAME[r.stage], href: `/registry?lead=${r.id}`, text: r.note?.text ?? "" })),
    ...s.products.map((p) => ({ kind: "Price", title: p.name, note: p.spec, href: "/products", text: p.id })),
    ...s.suppliers.map((p) => ({ kind: "Supplier", title: p.name, note: `${p.region}, ${p.categories.join(", ")}`, href: "/suppliers", text: "" })),
  ];
  const score = (h: (typeof all)[number]) => { const t = h.title.toLowerCase(), n = h.note.toLowerCase(), x = h.text.toLowerCase(); let k = 0; for (const w of words) { const a = t.startsWith(w) ? 6 : t.includes(` ${w}`) ? 5 : t.includes(w) ? 4 : n.includes(w) ? 2 : x.includes(w) ? 1 : 0; if (!a) return 0; k += a; } return k + (h.kind === "Decision" ? 1 : 0); };
  return all.map((h) => ({ h, k: score(h) })).filter((x) => x.k > 0).sort((a, b) => b.k - a.k).slice(0, max).map(({ h: { text: _t, ...h } }) => h);
}
