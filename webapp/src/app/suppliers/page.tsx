import { load } from "@/lib/store";
import { SupplierEditor, AddSupplier } from "@/components/Actions";
import { Head } from "@/components/ui";
import { CATEGORY_LABEL } from "@/lib/agents/rfq";

export const metadata = { title: "Suppliers" };
export const dynamic = "force-dynamic";

export default function Suppliers() {
  const s = load(), used = (id: string) => s.orders.filter((o) => o.supplierId === id && !["shipped", "closed"].includes(o.status)).reduce((a, o) => a + o.qtyT, 0);
  return (
    <div>
      <Head title="Suppliers" how={<p>These numbers choose the supplier for an order, check the time against the buyer&apos;s deadline, and check how much a supplier can still make this month. Enter the real payment terms: without them you are reminded before every purchase order. To stop using a supplier, untick &ldquo;In use&rdquo;; the history stays.</p>}>Who makes your charcoal, how much, and how fast.</Head>
      {[...s.suppliers].sort((a, b) => Number(b.active) - Number(a.active)).map((p) => <article className="card" key={p.id} style={p.active ? undefined : { opacity: 0.6 }}><div className="row" style={{ marginTop: 0 }}><b style={{ fontSize: 17 }}>{p.name}</b><span className="tag">{p.role === "primary" ? "first choice" : p.role}</span><span className="mute">{p.region}. {p.categories.map((c) => CATEGORY_LABEL[c] ?? c).join(", ")}</span>{(!p.paymentTerms || /^not entered$/i.test(p.paymentTerms)) && p.active && <span className="tag medium">payment terms missing</span>}</div><SupplierEditor p={/^not entered$/i.test(p.paymentTerms) ? { ...p, paymentTerms: "" } : p} usedT={used(p.id)} /></article>)}
      <AddSupplier />
    </div>
  );
}
