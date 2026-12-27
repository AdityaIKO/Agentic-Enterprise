import Link from "next/link";
import type { Category, Store } from "@/lib/types";
import { notesFor } from "@/lib/market/watch";

export const MARK = { hold: { cls: "high", label: "Cannot be promised now" }, careful: { cls: "medium", label: "Ask first" }, know: { cls: "", label: "Good to know" } } as const;
/** What Market watch knows about this country and product: the serious notes open, the rest behind a click. */
export function WatchBox({ s, country, category }: { s: Pick<Store, "today" | "market">; country?: string | null; category?: Category | null }) {
  const all = notesFor(s, country, category); if (!all.length) return null; const hot = all.filter((n) => n.effect !== "know"), rest = all.filter((n) => n.effect === "know");
  return <div className="card">{hot.map((n) => <div key={n.id} style={{ marginBottom: 14 }}><span className={`tag ${MARK[n.effect].cls}`}>{MARK[n.effect].label}</span><b>{n.title}</b><p style={{ margin: "8px 0 0" }}>{n.advice}</p></div>)}
    {rest.length > 0 && <details className="more" open={!hot.length && rest.length === 1}><summary>Good to know about {country} ({rest.length})</summary><ul className="tight">{rest.map((n) => <li key={n.id}><b>{n.title}.</b> {n.advice}</li>)}</ul></details>}
    <p className="mute small" style={{ margin: "10px 0 0" }}><Link href="/market">Where this comes from</Link></p></div>;
}
